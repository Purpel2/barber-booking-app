import type Stripe from "stripe";
import { prisma } from "@/lib/prisma";

export type LocalSubscriptionStatus = "ACTIVE" | "PAUSED" | "CANCELED" | "EXPIRED";

/** Mapowanie statusu Stripe na status lokalny (uprawnienia do korzyści). */
export function mapStripeStatus(stripeStatus: string, isPaused: boolean): LocalSubscriptionStatus {
    if (isPaused) return "PAUSED";
    switch (stripeStatus) {
        case "active":
        case "trialing":
        case "past_due":
            return "ACTIVE";
        case "paused":
            return "PAUSED";
        case "canceled":
        case "incomplete_expired":
            return "CANCELED";
        default:
            return "EXPIRED";
    }
}

/** Okres rozliczeniowy subskrypcji Stripe: od wersji API 2025-03 na pozycji subskrypcji, w starszych na samej subskrypcji. */
export function subscriptionPeriod(sub: Stripe.Subscription): { start: Date; end: Date } {
    const item = sub.items?.data?.[0] as (Stripe.SubscriptionItem & { current_period_start?: number; current_period_end?: number }) | undefined;
    const legacy = sub as unknown as { current_period_start?: number; current_period_end?: number };
    const start = item?.current_period_start ?? legacy.current_period_start ?? sub.start_date;
    const end = item?.current_period_end ?? legacy.current_period_end ?? sub.start_date + 30 * 86400;
    return { start: new Date(start * 1000), end: new Date(end * 1000) };
}

/**
 * Upsert lokalnej subskrypcji ze stanu Stripe. `userId`/`planId` z metadanych (ustawiane przy Checkout).
 * Nowy okres rozliczeniowy zeruje bonusowe wizyty.
 */
export async function syncSubscriptionFromStripe(sub: Stripe.Subscription): Promise<{ id: string } | null> {
    const userId = sub.metadata?.userId;
    const priceId = sub.items?.data?.[0]?.price?.id;
    const plan = sub.metadata?.planId
        ? await prisma.membershipPlan.findUnique({ where: { id: sub.metadata.planId }, select: { id: true } })
        : priceId
        ? await prisma.membershipPlan.findFirst({ where: { stripePriceId: priceId }, select: { id: true } })
        : null;

    const existing = await prisma.userSubscription.findUnique({
        where: { stripeSubscriptionId: sub.id },
        select: { id: true, currentPeriodStart: true },
    });
    if (!existing && (!userId || !plan)) {
        console.error(`[Billing] Subskrypcja ${sub.id} bez userId/planId w metadanych — pominięto.`);
        return null;
    }

    const { start, end } = subscriptionPeriod(sub);
    const isPaused = Boolean(sub.pause_collection);
    const newPeriod = !existing?.currentPeriodStart || existing.currentPeriodStart.getTime() !== start.getTime();
    const data = {
        status: mapStripeStatus(sub.status, isPaused),
        stripeStatus: sub.status,
        stripeCustomerId: typeof sub.customer === "string" ? sub.customer : sub.customer?.id ?? null,
        currentPeriodStart: start,
        expiresAt: end,
        cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
        pausedAt: isPaused ? new Date() : null,
        ...(plan ? { planId: plan.id } : {}),
        ...(newPeriod ? { bonusVisits: 0 } : {}),
    };

    if (existing) {
        await prisma.userSubscription.update({ where: { id: existing.id }, data });
        return { id: existing.id };
    }

    await prisma.userSubscription.updateMany({
        where: { userId: userId!, status: { in: ["ACTIVE", "PAUSED"] }, stripeSubscriptionId: null },
        data: { status: "CANCELED" },
    });
    await prisma.user
        .updateMany({ where: { id: userId!, stripeCustomerId: null }, data: { stripeCustomerId: data.stripeCustomerId } })
        .catch(() => undefined);
    const created = await prisma.userSubscription.create({
        data: { ...data, userId: userId!, planId: plan!.id, paymentMethod: "ONLINE", stripeSubscriptionId: sub.id },
        select: { id: true },
    });
    return created;
}

const DAY_MS = 86_400_000;

/** Ta sama data dnia miesiąca `months` później (UTC), przycięta do końca krótszego miesiąca. */
function addMonthsUtc(d: Date, months: number): Date {
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + months;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()));
}

/**
 * Początek bieżącego okresu do liczenia wykorzystania pakietu:
 * 1. okres ze Stripe (currentPeriodStart), jeśli już się zaczął,
 * 2. subskrypcje bez Stripe: 30 dni przed wygaśnięciem, o ile ta data już minęła,
 * 3. w pozostałych przypadkach (np. pakiet nadany ręcznie na rok) ostatnia miesięczna rocznica założenia.
 */
export function usagePeriodStart(sub: { currentPeriodStart: Date | null; expiresAt: Date; createdAt?: Date | null }, now: Date = new Date()): Date {
    if (sub.currentPeriodStart && sub.currentPeriodStart <= now) return sub.currentPeriodStart;
    const legacy = new Date(sub.expiresAt.getTime() - 30 * DAY_MS);
    if (legacy <= now) return legacy;
    if (sub.createdAt && sub.createdAt <= now) {
        let months = (now.getUTCFullYear() - sub.createdAt.getUTCFullYear()) * 12 + (now.getUTCMonth() - sub.createdAt.getUTCMonth());
        let start = addMonthsUtc(sub.createdAt, months);
        while (start > now && months > 0) start = addMonthsUtc(sub.createdAt, --months);
        return start;
    }
    return new Date(now.getTime() - 30 * DAY_MS);
}
