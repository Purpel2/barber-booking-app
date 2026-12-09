import { prisma } from "@/lib/prisma";

export const VIP_VALID_STATUSES = ["ACTIVE", "PAUSED", "CANCELED"] as const;

export type VipStatus = (typeof VIP_VALID_STATUSES)[number];

export interface CurrentVipMembership {
    planId: string;
    planName: string;
    status: VipStatus;
    expiresAt: Date;
    cancelAtPeriodEnd: boolean;
}

function isVipStatus(value: string): value is VipStatus {
    return (VIP_VALID_STATUSES as readonly string[]).includes(value);
}

/** Bieżące członkostwo VIP klienta albo null (brak, wygasło lub status spoza listy). */
export async function getCurrentVipMembership(userId: string, now = new Date()): Promise<CurrentVipMembership | null> {
    const row = await prisma.userSubscription.findFirst({
        where: { userId, status: { in: [...VIP_VALID_STATUSES] }, expiresAt: { gt: now } },
        orderBy: { expiresAt: "desc" },
        select: { planId: true, status: true, expiresAt: true, cancelAtPeriodEnd: true, plan: { select: { name: true } } },
    });
    if (!row || !isVipStatus(row.status)) return null;
    return {
        planId: row.planId,
        planName: row.plan.name,
        status: row.status,
        expiresAt: row.expiresAt,
        cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    };
}

/** Czy checkout nowego planu jest zablokowany (ten sam warunek co w /membership/checkout). */
export function blocksNewCheckout(m: Pick<CurrentVipMembership, "status"> | null): boolean {
    return m?.status === "ACTIVE" || m?.status === "PAUSED";
}

/**
 * Krótki opis stanu członkostwa dla klienta.
 * Anulowana (lub z wyłączonym odnowieniem) działa do końca opłaconego okresu – klient musi to zobaczyć.
 */
export function vipStatusText(m: Pick<CurrentVipMembership, "status" | "cancelAtPeriodEnd">, expiresLabel: string): string {
    if (m.status === "PAUSED") return `Wstrzymana, ważna do ${expiresLabel}`;
    if (m.status === "CANCELED" || m.cancelAtPeriodEnd) return `Bez odnowienia, ważna do ${expiresLabel}`;
    return `Aktywna, odnowienie ${expiresLabel}`;
}
