import { prisma } from "@/lib/prisma";
import { syncSubscriptionFromStripe } from "@/lib/membership/billing";

export type OpResult = { ok: true; message: string } | { ok: false; message: string };

async function loadSub(subscriptionId: string) {
    return prisma.userSubscription.findUnique({
        where: { id: subscriptionId },
        select: { id: true, userId: true, status: true, stripeSubscriptionId: true, cancelAtPeriodEnd: true },
    });
}

async function stripeClient() {
    if (!process.env.STRIPE_SECRET_KEY) throw new Error("Brak konfiguracji Stripe (STRIPE_SECRET_KEY).");
    return (await import("@/lib/stripe")).stripe;
}

/** Wstrzymanie / wznowienie. Pauza wstrzymuje płatności i korzyści (status PAUSED). */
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
    return { ok: true, message: paused ? "Subskrypcja wstrzymana — korzyści i płatności zawieszone." : "Subskrypcja wznowiona." };
}

/** Anulowanie na koniec okresu (true) lub cofnięcie anulowania (false). Korzyści do końca opłaconego okresu. */
export async function setCancelAtPeriodEnd(subscriptionId: string, cancel: boolean): Promise<OpResult> {
    const sub = await loadSub(subscriptionId);
    if (!sub) return { ok: false, message: "Nie znaleziono subskrypcji." };
    if (sub.stripeSubscriptionId) {
        const stripe = await stripeClient();
        const updated = await stripe.subscriptions.update(sub.stripeSubscriptionId, { cancel_at_period_end: cancel });
        await syncSubscriptionFromStripe(updated);
    } else {
        await prisma.userSubscription.update({ where: { id: sub.id }, data: { cancelAtPeriodEnd: cancel } });
    }
    return {
        ok: true,
        message: cancel ? "Subskrypcja zakończy się z końcem opłaconego okresu." : "Automatyczne odnawianie przywrócone.",
    };
}

/** Zmiana planu w Stripe (z proporcjonalnym rozliczeniem). */
export async function switchSubscriptionPlanTo(subscriptionId: string, planId: string): Promise<OpResult> {
    const [sub, plan] = await Promise.all([
        loadSub(subscriptionId),
        prisma.membershipPlan.findUnique({ where: { id: planId }, select: { id: true, name: true, isActive: true, stripePriceId: true } }),
    ]);
    if (!sub) return { ok: false, message: "Nie znaleziono subskrypcji." };
    if (!plan?.isActive || !plan.stripePriceId) return { ok: false, message: "Ten pakiet nie jest dostępny w sprzedaży." };
    if (!sub.stripeSubscriptionId) {
        return { ok: false, message: "Zmiana pakietu wymaga płatności online — wybierz pakiet na stronie Klubu VIP." };
    }
    const stripe = await stripeClient();
    const current = await stripe.subscriptions.retrieve(sub.stripeSubscriptionId);
    const itemId = current.items.data[0]?.id;
    if (!itemId) return { ok: false, message: "Subskrypcja w Stripe nie ma pozycji do zmiany." };
    const updated = await stripe.subscriptions.update(sub.stripeSubscriptionId, {
        items: [{ id: itemId, price: plan.stripePriceId }],
        proration_behavior: "create_prorations",
        metadata: { ...current.metadata, planId: plan.id },
    });
    await syncSubscriptionFromStripe(updated);
    return { ok: true, message: `Zmieniono pakiet na „${plan.name}”. Różnica zostanie rozliczona na najbliższej fakturze.` };
}
