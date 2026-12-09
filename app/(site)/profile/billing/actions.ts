"use server";

import { prisma } from "@/lib/prisma";
import { createClient } from "@/utils/supabase/server";
import { revalidatePath } from "next/cache";
import { fetchAndStoreReceiptUrl, linkStripeCustomer } from "@/lib/finance/stripe-documents";
import { syncSubscriptionFromStripe } from "@/lib/membership/billing";
import { notifyVipRenewalTurnedOff } from "@/lib/membership/vip-notifications";
import {
    setCancelAtPeriodEnd,
    cancelPendingPlanChange,
    setSubscriptionPaused,
    switchSubscriptionPlanTo,
    type OpResult,
} from "@/lib/membership/subscription-ops";

type ClientResult = { success: boolean; message: string; status?: string };

/**
 * Zapisuje subskrypcję prosto ze Stripe po powrocie z płatności, bez czekania na webhook.
 * Dane pochodzą wyłącznie z API Stripe (klucz serwera); sesja musi należeć do zalogowanego klienta i być opłacona,
 * a status karnetu wynika ze statusu subskrypcji w Stripe.
 * @param sessionId - Identyfikator sesji Stripe Checkout z adresu powrotu.
 * @param userId - Zalogowany klient.
 */
async function syncSubscriptionFromCheckoutSession(sessionId: string, userId: string): Promise<void> {
    if (!process.env.STRIPE_SECRET_KEY) return;
    try {
        const { stripe } = await import("@/lib/stripe");
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        const owner = session.metadata?.userId ?? session.client_reference_id;
        const paid = session.payment_status === "paid" || session.payment_status === "no_payment_required";
        if (session.mode !== "subscription" || owner !== userId || session.status !== "complete" || !paid || !session.subscription) return;
        const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
        const sub = await stripe.subscriptions.retrieve(subscriptionId);
        await syncSubscriptionFromStripe(sub);
        await linkStripeCustomer(userId, session.customer);
        revalidatePath("/profile/billing");
    } catch (err: unknown) {
        console.error("[Billing] Synchronizacja subskrypcji po powrocie ze Stripe nieudana:", err);
    }
}

async function ownSubscription(subscriptionId?: string): Promise<{ error: string } | { sub: { id: string; status: string } }> {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { error: "Musisz być zalogowany." };
    const sub = await prisma.userSubscription.findFirst({
        where: subscriptionId
            ? { id: subscriptionId, userId: user.id }
            : { userId: user.id, status: { in: ["ACTIVE", "PAUSED"] }, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
        select: { id: true, status: true },
    });
    if (!sub) return { error: "Nie znaleziono subskrypcji." };
    return { sub };
}

function done(res: OpResult, status?: string): ClientResult {
    revalidatePath("/profile");
    revalidatePath("/profile/billing");
    return { success: res.ok, message: res.message, ...(status ? { status } : {}) };
}

async function guarded(fn: () => Promise<ClientResult>): Promise<ClientResult> {
    try {
        return await fn();
    } catch (err) {
        console.error("Błąd operacji na subskrypcji:", err);
        return { success: false, message: "Nie udało się połączyć z systemem płatności. Spróbuj ponownie." };
    }
}

/** Zmiana pakietu od następnego okresu (bez dopłat). */
export async function switchSubscriptionPlan(newPlanId: string): Promise<ClientResult> {
    return guarded(async () => {
        const own = await ownSubscription();
        if ("error" in own) return { success: false, message: "Nie masz aktywnej subskrypcji – wybierz pakiet na stronie Klubu VIP." };
        return done(await switchSubscriptionPlanTo(own.sub.id, newPlanId));
    });
}

/** Cofnięcie zaplanowanej zmiany pakietu. */
export async function cancelPlanChange(subscriptionId: string): Promise<ClientResult> {
    return guarded(async () => {
        const own = await ownSubscription(subscriptionId);
        if ("error" in own) return { success: false, message: own.error };
        return done(await cancelPendingPlanChange(own.sub.id));
    });
}

/** Wstrzymanie / wznowienie subskrypcji. */
export async function togglePauseSubscription(subscriptionId: string): Promise<ClientResult> {
    return guarded(async () => {
        const own = await ownSubscription(subscriptionId);
        if ("error" in own) return { success: false, message: own.error };
        const pause = own.sub.status !== "PAUSED";
        return done(await setSubscriptionPaused(own.sub.id, pause), pause ? "PAUSED" : "ACTIVE");
    });
}

/** Wyłączenie odnawiania (koniec z końcem okresu). */
export async function cancelSubscription(subscriptionId: string): Promise<ClientResult> {
    return guarded(async () => {
        const own = await ownSubscription(subscriptionId);
        if ("error" in own) return { success: false, message: own.error };
        const res = await setCancelAtPeriodEnd(own.sub.id, true);
        if (res.ok) await notifyVipRenewalTurnedOff(own.sub.id);
        return done(res);
    });
}

/** Przywrócenie odnawiania. */
export async function reactivateSubscription(subscriptionId: string): Promise<ClientResult> {
    return guarded(async () => {
        const own = await ownSubscription(subscriptionId);
        if ("error" in own) return { success: false, message: own.error };
        return done(await setCancelAtPeriodEnd(own.sub.id, false));
    });
}

/**
 * Stan aktywacji subskrypcji po powrocie ze Stripe Checkout.
 * Subskrypcja powstaje w webhooku, więc strona sukcesu odpytuje ten status, zamiast od razu ogłaszać aktywację.
 */
export async function getSubscriptionActivationStatus(sessionId?: string): Promise<{ active: boolean; planName: string | null }> {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { active: false, planName: null };
    const find = () =>
        prisma.userSubscription.findFirst({
            where: { userId: user.id, status: { in: ["ACTIVE", "PAUSED"] }, expiresAt: { gt: new Date() } },
            select: { plan: { select: { name: true } } },
            orderBy: { createdAt: "desc" },
        });
    let sub = await find();
    if (!sub && sessionId && /^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
        await syncSubscriptionFromCheckoutSession(sessionId, user.id);
        sub = await find();
    }
    return { active: Boolean(sub), planName: sub?.plan.name ?? null };
}

/**
 * Otwiera Stripe Customer Portal: karta, faktury i anulowanie subskrypcji.
 * Wymaga klienta Stripe przypisanego do konta (po pierwszej płatności online).
 */
export async function createBillingPortalSessionAction(): Promise<{ url?: string; error?: string }> {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { error: "Musisz być zalogowany." };
    if (!process.env.STRIPE_SECRET_KEY) return { error: "Płatności online są chwilowo niedostępne." };

    const row = await prisma.user.findUnique({ where: { id: user.id }, select: { stripeCustomerId: true } });
    if (!row?.stripeCustomerId) return { error: "Panel płatności będzie dostępny po pierwszej płatności online." };

    try {
        const { stripe } = await import("@/lib/stripe");
        const origin = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
        const session = await stripe.billingPortal.sessions.create({ customer: row.stripeCustomerId, return_url: `${origin}/profile/billing`, locale: "pl" });
        return { url: session.url };
    } catch (err) {
        console.error("Błąd createBillingPortalSessionAction:", err);
        return { error: "Nie udało się otworzyć panelu płatności. Spróbuj ponownie za chwilę." };
    }
}

/**
 * Potwierdzenie płatności online „na żądanie”: gdy link nie został zapisany (stara wizyta / webhook nie dotarł),
 * pobieramy go ze Stripe i zapisujemy. Tylko własne transakcje klienta.
 */
export async function getPaymentReceiptAction(transactionId: string): Promise<{ url?: string; error?: string }> {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { error: "Musisz być zalogowany." };
    const tx = await prisma.transaction.findFirst({
        where: { id: transactionId, userId: user.id, paymentMethod: "ONLINE" },
        select: { id: true, type: true, receiptUrl: true, stripePaymentIntentId: true, refundOf: { select: { id: true, receiptUrl: true, stripePaymentIntentId: true } } },
    });
    if (!tx) return { error: "Nie znaleziono płatności." };
    const target = tx.type === "REFUND" && tx.refundOf ? tx.refundOf : tx;
    if (target.receiptUrl) return { url: target.receiptUrl };
    if (!target.stripePaymentIntentId) return { error: "Potwierdzenie płatności wysłaliśmy e-mailem." };
    try {
        const url = await fetchAndStoreReceiptUrl(target.id, target.stripePaymentIntentId);
        if (!url) return { error: "Potwierdzenie płatności wysłaliśmy e-mailem." };
        revalidatePath("/profile/billing");
        return { url };
    } catch (err) {
        console.error("[billing] Nie pobrano potwierdzenia ze Stripe:", err);
        return { error: "Nie udało się pobrać potwierdzenia – spróbuj za chwilę." };
    }
}
