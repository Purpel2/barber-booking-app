import type { Prisma, PrismaClient } from "@prisma/client";
import { computeBarberCommission, type CommissionSummary, type CommissionTx } from "@/lib/finance/commissions";

export type LedgerTxForCommission = {
    id: string;
    number: string;
    createdAt: Date;
    type: CommissionTx["type"];
    totalAmount: Prisma.Decimal;
    tipAmount: Prisma.Decimal;
    items: { productId: string | null; totalPrice: Prisma.Decimal }[];
    refundOf: { type: CommissionTx["type"]; totalAmount: Prisma.Decimal; tipAmount: Prisma.Decimal; items: { productId: string | null; totalPrice: Prisma.Decimal }[] } | null;
};

/** Transakcja z księgi w postaci wejścia do obliczeń prowizji. */
export const toCommissionTx = (t: LedgerTxForCommission): CommissionTx => ({
    id: t.id,
    number: t.number,
    createdAt: t.createdAt,
    type: t.type,
    totalAmount: Number(t.totalAmount),
    tipAmount: Number(t.tipAmount),
    items: t.items.map((i) => ({ isProduct: Boolean(i.productId), totalPrice: Number(i.totalPrice) })),
    refundOf: t.refundOf
        ? {
              type: t.refundOf.type,
              totalAmount: Number(t.refundOf.totalAmount),
              tipAmount: Number(t.refundOf.tipAmount),
              items: t.refundOf.items.map((i) => ({ isProduct: Boolean(i.productId), totalPrice: Number(i.totalPrice) })),
          }
        : null,
});

export const COMMISSION_TX_SELECT = {
    id: true,
    number: true,
    createdAt: true,
    type: true,
    totalAmount: true,
    tipAmount: true,
    barberId: true,
    items: { select: { productId: true, totalPrice: true } },
    refundOf: { select: { type: true, totalAmount: true, tipAmount: true, items: { select: { productId: true, totalPrice: true } } } },
} as const;

/** Stawki barbera w formacie silnika (najnowsze pierwsze). */
export async function loadBarberCommissionRates(client: PrismaClient | Prisma.TransactionClient, barberId: string) {
    const rows = await client.barberCommissionRate.findMany({
        where: { barberId },
        orderBy: { effectiveFrom: "desc" },
        select: { effectiveFrom: true, serviceCommissionPercent: true, productCommissionPercent: true },
    });
    return rows.map((r) => ({
        effectiveFrom: r.effectiveFrom,
        servicePercent: Number(r.serviceCommissionPercent),
        productPercent: Number(r.productCommissionPercent),
    }));
}

/** Prowizja barbera za okres [start, endExclusive) — ta sama ścieżka co raport prowizji. */
export async function loadBarberCommissionSummary(
    client: PrismaClient | Prisma.TransactionClient,
    barberId: string,
    start: Date,
    endExclusive: Date
): Promise<CommissionSummary & { rates: { servicePercent: number; productPercent: number } }> {
    const [transactions, rates] = await Promise.all([
        client.transaction.findMany({
            where: { barberId, createdAt: { gte: start, lt: endExclusive } },
            select: COMMISSION_TX_SELECT,
            orderBy: { createdAt: "asc" },
        }),
        loadBarberCommissionRates(client, barberId),
    ]);
    const summary = computeBarberCommission(
        transactions.map((t) => toCommissionTx(t as LedgerTxForCommission)),
        rates
    );
    const current = rates.find((r) => r.effectiveFrom.getTime() <= endExclusive.getTime());
    return { ...summary, rates: { servicePercent: current?.servicePercent ?? 40, productPercent: current?.productPercent ?? 10 } };
}
