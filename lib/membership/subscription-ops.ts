import { prisma } from "@/lib/prisma";
import { subscriptionPeriod, syncSubscriptionFromStripe } from "@/lib/membership/billing";

const warsawDayMonth = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "numeric", month: "long" });

export type OpResult = { ok: true; message: string } | { ok: false; message: string };

async function loadSub(subscriptionId: string) {
    return prisma.userSubscription.findUnique({
        where: { id: subscriptionId },
        select: {
            id: true,
            userId: true,
            status: true,
            stripeSubscriptionId: true,
            cancelAtPeriodEnd: true,
            pendingPlanId: true,
            plan: { select: { id: true, name: true, stripePriceId: true } },
        },
    });
}

/** Powiadomienie w aplikacji o zmianie karnetu VIP (dzwonek klienta). Błąd zapisu nie przerywa operacji. */
async function notifySubscriptionChange(userId: string, title: string, message: string): Promise<void> {
    await prisma.notification
        .create({ data: { userId, title, message, type: "SUBSCRIPTION", linkUrl: "/profile/billing" } })
        .catch((err: unknown) => console.error("Błąd powiadomienia o zmianie karnetu:", err));
}

async function stripeClient() {
    if (!process.env.STRIPE_SECRET_KEY) throw new Error("Brak konfiguracji Stripe (STRIPE_SECRET_KEY).");
    return (await import("@/lib/stripe")).stripe;
}

/** Wstrzymanie / wznowienie odnawiania. Pauza wstrzymuje kolejne płatności; korzyści działają do końca opłaconego okresu. */
export async function setSubscriptionPaused(subscriptionId: string, paused: boolean): Promise<OpResult> {
    const sub = await loadSub(subscriptionId);
    if (!sub) return { ok: false, message: "Nie znaleziono subskrypcji." };
    if (sub.stripeSubscriptionId) {
        const stripe = await stripeClient();
        const updated = await stripe.subscriptions.update(sub.stripeSubscriptionId, {
            pause_collection: paused ? { behavior: "void" } : "",
        });
        await syncSubscriptionFromStripe(updated);
    } else {
        await prisma.userSubscription.update({
            where: { id: sub.id },
            data: { status: paused ? "PAUSED" : "ACTIVE", pausedAt: paused ? new Date() : null },
        });
    }
    const message = paused
        ? "Odnawianie wstrzymane. Wizyty z pakietu działają do końca opłaconego okresu."
        : "Karnet wznowiony. Kolejna opłata zgodnie z harmonogramem.";
    await notifySubscriptionChange(sub.userId, paused ? "Karnet VIP wstrzymany" : "Karnet VIP wznowiony", message);
    return { ok: true, message };
}

/** Anulowanie na koniec okresu (true) lub cofnięcie anulowania (false). Korzyści do końca opłaconego okresu. */
export async function setCancelAtPeriodEnd(subscriptionId: string, cancel: boolean): Promise<OpResult> {
    const sub = await loadSub(subscriptionId);
    if (!sub) return { ok: false, message: "Nie znaleziono subskrypcji." };
    if (sub.stripeSubscriptionId) {
        const stripe = await stripeClient();
        const revert = cancel && sub.pendingPlanId ? await revertPendingParams(sub.stripeSubscriptionId, sub.plan.stripePriceId) : {};
        const updated = await stripe.subscriptions.update(sub.stripeSubscriptionId, { cancel_at_period_end: cancel, ...revert });
        await syncSubscriptionFromStripe(updated);
    } else {
        await prisma.userSubscription.update({ where: { id: sub.id }, data: { cancelAtPeriodEnd: cancel } });
    }
    const message = cancel ? "Subskrypcja zakończy się z końcem opłaconego okresu." : "Automatyczne odnawianie przywrócone.";
    await notifySubscriptionChange(sub.userId, cancel ? "Odnawianie karnetu wyłączone" : "Odnawianie karnetu włączone", message);
    return { ok: true, message };
}

/**
 * Parametry aktualizacji Stripe cofające zaplanowaną zmianę pakietu: przywrócona cena obecnego pakietu, bez rozliczeń.
 * @param stripeSubscriptionId - ID subskrypcji w Stripe.
 * @param currentPriceId - Cena obecnego pakietu w Stripe.
 */
async function revertPendingParams(stripeSubscriptionId: string, currentPriceId: string | null) {
    const stripe = await stripeClient();
    const current = await stripe.subscriptions.retrieve(stripeSubscriptionId);
    const itemId = current.items.data[0]?.id;
    return {
        ...(itemId && currentPriceId ? { items: [{ id: itemId, price: currentPriceId }], proration_behavior: "none" as const } : {}),
        metadata: { pendingPlanId: "", pendingPlanFrom: "" },
    };
}

/**
 * Zmiana pakietu od następnego okresu: do końca opłaconego okresu zostaje obecny pakiet i jego wizyty,
 * a od odnowienia obowiązuje nowa cena i nowa pula. Bez dopłat i proporcjonalnych rozliczeń.
 * Wybór obecnego pakietu przy zaplanowanej zmianie cofa tę zmianę.
 */
export async function switchSubscriptionPlanTo(subscriptionId: string, planId: string): Promise<OpResult> {
    const [sub, plan] = await Promise.all([
        loadSub(subscriptionId),
        prisma.membershipPlan.findUnique({ where: { id: planId }, select: { id: true, name: true, isActive: true, stripePriceId: true } }),
    ]);
    if (!sub) return { ok: false, message: "Nie znaleziono subskrypcji." };
    if (!sub.stripeSubscriptionId) {
        return { ok: false, message: "Zmiana pakietu wymaga płatności online – wybierz pakiet na stronie Klubu VIP." };
    }
    if (sub.status === "PAUSED") return { ok: false, message: "Wznów karnet, aby zmienić pakiet." };
    if (sub.cancelAtPeriodEnd) return { ok: false, message: "Włącz automatyczne odnawianie, aby zmienić pakiet od następnego okresu." };
    if (plan?.id === sub.plan.id) {
        if (!sub.pendingPlanId) return { ok: false, message: "To Twój obecny pakiet." };
        return cancelPendingPlanChange(subscriptionId);
    }
    if (!plan?.isActive || !plan.stripePriceId) return { ok: false, message: "Ten pakiet nie jest dostępny w sprzedaży." };

    const stripe = await stripeClient();
    const current = await stripe.subscriptions.retrieve(sub.stripeSubscriptionId);
    const itemId = current.items.data[0]?.id;
    if (!itemId) return { ok: false, message: "Subskrypcja w Stripe nie ma pozycji do zmiany." };
    const { end } = subscriptionPeriod(current);
    const updated = await stripe.subscriptions.update(sub.stripeSubscriptionId, {
        items: [{ id: itemId, price: plan.stripePriceId }],
        proration_behavior: "none",
        metadata: { planId: sub.plan.id, pendingPlanId: plan.id, pendingPlanFrom: String(Math.floor(end.getTime() / 1000)) },
    });
    await syncSubscriptionFromStripe(updated);
    const from = warsawDayMonth.format(end);
    const message = `Od ${from} Twój pakiet to „${plan.name}”. Do tego dnia korzystasz z pakietu „${sub.plan.name}”.`;
    await notifySubscriptionChange(sub.userId, `Zmiana pakietu od ${from}`, message);
    return { ok: true, message };
}

/** Cofnięcie zaplanowanej zmiany pakietu: zostaje obecny pakiet i jego cena. */
export async function cancelPendingPlanChange(subscriptionId: string): Promise<OpResult> {
    const sub = await loadSub(subscriptionId);
    if (!sub) return { ok: false, message: "Nie znaleziono subskrypcji." };
    if (!sub.pendingPlanId || !sub.stripeSubscriptionId) return { ok: false, message: "Nie ma zaplanowanej zmiany pakietu." };
    const stripe = await stripeClient();
    const updated = await stripe.subscriptions.update(sub.stripeSubscriptionId, await revertPendingParams(sub.stripeSubscriptionId, sub.plan.stripePriceId));
    await syncSubscriptionFromStripe(updated);
    const message = `Anulowano zmianę pakietu. Zostajesz przy pakiecie „${sub.plan.name}”.`;
    await notifySubscriptionChange(sub.userId, "Zmiana pakietu anulowana", message);
    return { ok: true, message };
}
