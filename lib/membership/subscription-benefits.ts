import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { resolvePlanQuota } from "@/lib/membership/plan-quota";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { usagePeriodStart } from "@/lib/membership/billing";

export interface SubscriptionBenefitBalance {
    hasActiveSubscription: boolean;
    subscriptionId?: string;
    planId?: string;
    planName?: string;
    expiresAt?: Date;
    fullServicesTotal: number;
    fullServicesUsed: number;
    fullServicesRemaining: number;
    refreshServicesTotal: number;
    refreshServicesUsed: number;
    refreshServicesRemaining: number;
    canUseFreeVisit: boolean;
}

/**
 * Pobiera rzeczywisty stan limitów i wykorzystania pakietu VIP klienta na podstawie bazy danych.
 */
export async function getSubscriptionBenefitBalance(userId: string, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<SubscriptionBenefitBalance> {
    if (!db.userSubscription?.findFirst) {
        return {
            hasActiveSubscription: false,
            fullServicesTotal: 0,
            fullServicesUsed: 0,
            fullServicesRemaining: 0,
            refreshServicesTotal: 0,
            refreshServicesUsed: 0,
            refreshServicesRemaining: 0,
            canUseFreeVisit: false,
        };
    }

    const activeSub = await db.userSubscription.findFirst({
        where: {
            userId,
            status: { in: ["ACTIVE", "PAUSED"] },
            expiresAt: { gt: new Date() },
        },
        include: {
            plan: {
                include: {
                    benefitQuotas: true,
                },
            },
            usages: true,
        },
        orderBy: { createdAt: "desc" },
    });

    if (!activeSub) {
        return {
            hasActiveSubscription: false,
            fullServicesTotal: 0,
            fullServicesUsed: 0,
            fullServicesRemaining: 0,
            refreshServicesTotal: 0,
            refreshServicesUsed: 0,
            refreshServicesRemaining: 0,
            canUseFreeVisit: false,
        };
    }

    let quota = resolvePlanQuota(activeSub.plan);

    const periodStart = usagePeriodStart(activeSub);
    const periodUsages = (activeSub.usages || []).filter((u) => u.usedAt >= periodStart);
    const fullServicesUsed = periodUsages.filter((u) => u.benefitType === "FULL_SERVICE").length;
    const refreshServicesUsed = periodUsages.filter((u) => u.benefitType === "REFRESH_SERVICE").length;

    quota = { ...quota, fullServicesCount: quota.fullServicesCount + (activeSub.bonusVisits ?? 0) };

    const fullServicesRemaining = Math.max(0, quota.fullServicesCount - fullServicesUsed);
    const refreshServicesRemaining = Math.max(0, quota.refreshServicesCount - refreshServicesUsed);
    const canUseFreeVisit = fullServicesRemaining > 0 || refreshServicesRemaining > 0;

    return {
        hasActiveSubscription: true,
        subscriptionId: activeSub.id,
        planId: activeSub.plan.id,
        planName: activeSub.plan.name,
        expiresAt: activeSub.expiresAt,
        fullServicesTotal: quota.fullServicesCount,
        fullServicesUsed,
        fullServicesRemaining,
        refreshServicesTotal: quota.refreshServicesCount,
        refreshServicesUsed,
        refreshServicesRemaining,
        canUseFreeVisit,
    };
}

/**
 * Anuluje/usuwa zużycie benefitu VIP (np. przy odwołaniu wizyty przez klienta lub salon),
 * dzięki czemu klient odzyskuje darmową wizytę w okresie rozliczeniowym.
 */
export async function revertSubscriptionUsage(reservationId: string): Promise<boolean> {
    if (!prisma.subscriptionUsage?.deleteMany) return false;

    try {
        const deleted = await prisma.subscriptionUsage.deleteMany({
            where: { reservationId },
        });

        if (deleted.count > 0) {
            await recordAuditLog({
                action: "VIP_BENEFIT_REVERTED",
                entity: "Reservation",
                entityId: reservationId,
                reason: "Odwołanie wizyty — przywrócono limit darmowej wizyty w pakiecie VIP",
            });
        }

        return deleted.count > 0;
    } catch (err) {
        console.error("Błąd podczas przywracania limitu VIP:", err);
        return false;
    }
}

/**
 * Blokada salda pakietu na czas transakcji: rozliczenia różnych wizyt tego samego klienta (panel, rezerwacja online)
 * idą po kolei, więc dwa równoległe rozliczenia nie zobaczą tego samego „1 wolna”.
 */
export async function lockSubscriptionBalance(tx: Prisma.TransactionClient, subscriptionId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`vip_sub:${subscriptionId}`}))`;
}
