import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { evaluateDiscountCode, normalizeDiscountCode, type DiscountCodeRule } from "@/lib/discount-codes/core";

type Db = Prisma.TransactionClient | typeof prisma;

const ACTIVE_REDEMPTION: Prisma.DiscountCodeRedemptionWhereInput = { reservation: { status: { not: "CANCELLED" } } };

export interface LoadedDiscountCode {
    id: string;
    code: string;
    rule: DiscountCodeRule;
}

/**
 * Kod z liczbą użyć i werdyktem dla klienta. W transakcji rezerwacji wołane po `lockDiscountCode`,
 * więc dwa równoległe zapisy nie przekroczą limitu.
 */
export async function checkDiscountCode(
    raw: string,
    userId: string,
    db: Db = prisma,
    now = new Date()
): Promise<{ ok: true; code: LoadedDiscountCode } | { ok: false; error: string }> {
    const codeStr = normalizeDiscountCode(raw);
    const row = codeStr ? await db.discountCode.findUnique({ where: { code: codeStr } }) : null;
    const rule: DiscountCodeRule | null = row
        ? {
              kind: row.kind,
              userId: row.userId,
              discountType: row.discountType,
              value: Number(row.value),
              maxUses: row.maxUses,
              perUserLimit: row.perUserLimit,
              validFrom: row.validFrom,
              validUntil: row.validUntil,
              isActive: row.isActive,
          }
        : null;
    if (!row || !rule) return evaluateDiscountCode(null, { userId, now, usedTotal: 0, usedByUser: 0 }) as { ok: false; error: string };
    const [usedTotal, usedByUser] = await Promise.all([
        db.discountCodeRedemption.count({ where: { codeId: row.id, ...ACTIVE_REDEMPTION } }),
        db.discountCodeRedemption.count({ where: { codeId: row.id, userId, ...ACTIVE_REDEMPTION } }),
    ]);
    const verdict = evaluateDiscountCode(rule, { userId, now, usedTotal, usedByUser });
    if (!verdict.ok) return verdict;
    return { ok: true, code: { id: row.id, code: row.code, rule } };
}

/** Blokada kodu rabatowego w transakcji (licznik użyć nie przekroczy limitu przy równoczesnych rezerwacjach). */
export async function lockDiscountCode(tx: Prisma.TransactionClient, codeId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`discount_code:${codeId}`}))`;
}

/** Liczba użyć (nieanulowane wizyty) dla listy kodów – panel. */
export async function countActiveRedemptions(codeIds: string[]): Promise<Map<string, number>> {
    if (codeIds.length === 0) return new Map();
    const rows = await prisma.discountCodeRedemption.groupBy({
        by: ["codeId"],
        where: { codeId: { in: codeIds }, ...ACTIVE_REDEMPTION },
        _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.codeId, r._count._all]));
}
