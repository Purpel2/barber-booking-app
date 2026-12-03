"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { revalidatePath } from "next/cache";
import type { PosPaymentType, Prisma } from "@prisma/client";
import { toWarsawDayKey } from "@/lib/db/locks";
import { warsawRangeBounds } from "@/lib/admin/warsaw-range";
import { resolveLedgerRange, type LedgerPreset } from "@/lib/finance/ledger-range";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import {
    POS_PAYMENT_METHODS,
    getRefundState,
    roundMoney,
    sumPaymentsByMethod,
    type RefundState,
} from "@/lib/finance/ledger";
import { executeRefund, type RefundOptions } from "@/lib/finance/refund-core";

export type TransactionLedgerStatus = "COMPLETED" | "PARTIALLY_REFUNDED" | "REFUNDED" | "REFUND";

export interface TransactionDetailItem {
    id: string;
    number: string;
    createdAt: string;
    totalAmount: number;
    discountAmount: number;
    tipAmount: number;
    paymentMethod: string;
    paymentType?: string | null;
    payments: { method: string; amount: number }[];
    type: string;
    status: TransactionLedgerStatus;
    refundedAmount: number;
    refundableAmount: number;
    refundOf?: { id: string; number: string } | null;
    user?: {
        id: string;
        fullName: string;
        email: string | null;
        phone?: string | null;
        avatarUrl?: string | null;
    } | null;
    items: {
        id: string;
        name: string;
        quantity: number;
        unitPrice: number;
        totalPrice: number;
    }[];
}

function toLedgerStatus(type: string, state: RefundState): TransactionLedgerStatus {
    if (type === "REFUND") return "REFUND";
    if (state === "FULL") return "REFUNDED";
    if (state === "PARTIAL") return "PARTIALLY_REFUNDED";
    return "COMPLETED";
}

export interface LedgerQuery {
    preset?: string | null;
    from?: string | null;
    to?: string | null;
    type?: string | null;
    method?: string | null;
    search?: string | null;
    page?: number;
    pageSize?: number;
}

export interface LedgerEntry extends TransactionDetailItem {
    reservationId: string | null;
    reservationDayKey: string | null;
    notes: string | null;
    refunds: { id: string; number: string; createdAt: string; amount: number; method: string | null; notes: string | null }[];
}

export interface LedgerPage {
    entries: LedgerEntry[];
    total: number;
    page: number;
    pageSize: number;
    range: { preset: LedgerPreset; fromKey: string; toKey: string };
    summary: { gross: number; refunds: number; net: number; tips: number; count: number; cash: number; card: number; blik: number };
}

const LEDGER_TYPES = ["APPOINTMENT", "PRODUCT_SALE", "MEMBERSHIP", "REFUND", "TIP"] as const;

function ledgerWhere(q: LedgerQuery, start: Date, end: Date): Prisma.TransactionWhereInput {
    const and: Prisma.TransactionWhereInput[] = [{ createdAt: { gte: start, lt: end } }];
    if (q.type && (LEDGER_TYPES as readonly string[]).includes(q.type)) and.push({ type: q.type as (typeof LEDGER_TYPES)[number] });
    if (q.method && (POS_PAYMENT_METHODS as readonly string[]).includes(q.method)) {
        and.push({ payments: { some: { method: q.method as PosPaymentType } } });
    } else if (q.method === "ONLINE") {
        and.push({ paymentMethod: "ONLINE" });
    }
    const term = q.search?.trim();
    if (term) {
        and.push({
            OR: [
                { id: term },
                { number: { contains: term, mode: "insensitive" } },
                { user: { fullName: { contains: term, mode: "insensitive" } } },
                { user: { email: { contains: term, mode: "insensitive" } } },
                { notes: { contains: term, mode: "insensitive" } },
            ],
        });
    }
    return { AND: and };
}

/**
 * Rejestr transakcji (księga operacyjna, append-only) — paginacja i zakres dat po stronie serwera.
 * Zwroty, których transakcja pierwotna mieści się w tym samym zakresie, są zagnieżdżane pod nią
 * (nie liczą się jako osobne wiersze); zwroty do sprzedaży spoza zakresu pozostają osobnymi wierszami.
 */
export async function getAdminTransactions(query: LedgerQuery = {}): Promise<LedgerPage> {
    await assertPermission("VIEW_FINANCES");

    const range = resolveLedgerRange(query, toWarsawDayKey(new Date()));
    const { start, end } = warsawRangeBounds(range.fromKey, range.toKey);
    const pageSize = Math.min(100, Math.max(10, Math.round(query.pageSize ?? 25)));
    const page = Math.max(1, Math.round(query.page ?? 1));

    const base = ledgerWhere(query, start, end);
    const rootsWhere: Prisma.TransactionWhereInput = {
        AND: [base, { NOT: { type: "REFUND", refundOf: { createdAt: { gte: start, lt: end } } } }],
    };

    const [total, rows, allInRange] = await Promise.all([
        prisma.transaction.count({ where: rootsWhere }),
        prisma.transaction.findMany({
            where: rootsWhere,
            include: {
                user: { select: { id: true, fullName: true, email: true, phonePrefix: true, phoneBody: true, avatarUrl: true } },
                items: { include: { product: { select: { name: true, brand: true } } } },
                payments: { select: { method: true, amount: true } },
                refunds: {
                    select: { id: true, number: true, createdAt: true, totalAmount: true, paymentType: true, notes: true },
                    orderBy: { createdAt: "asc" },
                },
                refundOf: { select: { id: true, number: true } },
                reservation: { select: { id: true, startTime: true, services: { include: { service: { select: { name: true } } } } } },
            },
            orderBy: { createdAt: "desc" },
            skip: (page - 1) * pageSize,
            take: pageSize,
        }),
        prisma.transaction.findMany({
            where: base,
            select: { type: true, totalAmount: true, tipAmount: true, payments: { select: { method: true, amount: true } } },
        }),
    ]);

    const summary = { gross: 0, refunds: 0, net: 0, tips: 0, count: 0, cash: 0, card: 0, blik: 0 };
    for (const t of allInRange) {
        const amount = Number(t.totalAmount);
        if (t.type === "REFUND") summary.refunds += amount;
        else {
            summary.gross += amount;
            summary.count += 1;
            summary.tips += Number(t.tipAmount);
        }
    }
    const byMethod = sumPaymentsByMethod(allInRange.flatMap((t) => t.payments));
    summary.cash = byMethod.cash;
    summary.card = byMethod.card;
    summary.blik = byMethod.blik;
    summary.gross = roundMoney(summary.gross);
    summary.refunds = roundMoney(summary.refunds);
    summary.tips = roundMoney(summary.tips);
    summary.net = roundMoney(summary.gross + summary.refunds);

    const entries: LedgerEntry[] = rows.map((t) => {
        const phone = t.user?.phoneBody ? `${t.user.phonePrefix || "+48"} ${t.user.phoneBody}` : null;
        const totalAmount = Number(t.totalAmount);
        const refund = getRefundState(totalAmount, t.refunds.map((r) => Number(r.totalAmount)));
        const items =
            t.items.length > 0
                ? t.items.map((i) => ({
                      id: i.id,
                      name: i.product ? `${i.product.brand} - ${i.product.name}` : i.serviceName || "Pozycja",
                      quantity: i.quantity,
                      unitPrice: Number(i.unitPrice),
                      totalPrice: Number(i.totalPrice),
                  }))
                : t.reservation
                ? t.reservation.services.map((sv) => ({ id: sv.id, name: sv.service.name, quantity: 1, unitPrice: Number(sv.priceAtBooking), totalPrice: Number(sv.priceAtBooking) }))
                : [];
        return {
            id: t.id,
            number: t.number,
            createdAt: t.createdAt.toISOString(),
            totalAmount,
            discountAmount: Number(t.discountAmount),
            tipAmount: Number(t.tipAmount || 0),
            paymentMethod: t.paymentMethod,
            paymentType: t.paymentType,
            payments: t.payments.map((p) => ({ method: p.method, amount: Number(p.amount) })),
            type: t.type,
            status: toLedgerStatus(t.type, refund.state),
            refundedAmount: t.type === "REFUND" ? 0 : refund.refunded,
            refundableAmount: t.type === "REFUND" ? 0 : refund.remaining,
            refundOf: t.refundOf,
            user: t.user ? { id: t.user.id, fullName: t.user.fullName || "Klient Salonu", email: t.user.email, phone, avatarUrl: t.user.avatarUrl } : null,
            items,
            notes: t.notes,
            reservationId: t.reservation?.id ?? null,
            reservationDayKey: t.reservation ? toWarsawDayKey(t.reservation.startTime) : null,
            refunds: t.refunds.map((r) => ({
                id: r.id,
                number: r.number,
                createdAt: r.createdAt.toISOString(),
                amount: Number(r.totalAmount),
                method: r.paymentType,
                notes: r.notes,
            })),
        };
    });

    return { entries, total, page, pageSize, range, summary };
}

/** Eksport CSV całego zakresu księgi (nie tylko bieżącej strony). Wymaga EXPORT_DATA; zapis w dzienniku zdarzeń. */
export async function exportLedgerCsvAction(query: LedgerQuery): Promise<{ error?: string; filename?: string; headers?: string[]; rows?: (string | number)[][] }> {
    const user = await assertPermission("EXPORT_DATA");
    await assertPermission("VIEW_FINANCES");
    const range = resolveLedgerRange(query, toWarsawDayKey(new Date()));
    const { start, end } = warsawRangeBounds(range.fromKey, range.toKey);
    const rows = await prisma.transaction.findMany({
        where: ledgerWhere(query, start, end),
        select: {
            number: true,
            createdAt: true,
            type: true,
            totalAmount: true,
            discountAmount: true,
            tipAmount: true,
            paymentMethod: true,
            refundOf: { select: { number: true } },
            user: { select: { fullName: true } },
            payments: { select: { method: true, amount: true } },
        },
        orderBy: { createdAt: "asc" },
        take: 20000,
    });
    const fmt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    const filename = `rejestr-transakcji-${range.fromKey}_${range.toKey}`;
    await recordAuditLog({ userId: user.id, action: "DATA_EXPORTED", entity: "Transaction", entityId: filename, newValues: { rowCount: rows.length, scope: "ledger", ...range } });
    return {
        filename,
        headers: ["Numer", "Data (Warszawa)", "Typ", "Kwota", "Rabat", "Napiwek", "Gotówka", "Karta", "BLIK", "Online", "Klient", "Zwrot do"],
        rows: rows.map((t) => {
            const m = sumPaymentsByMethod(t.payments);
            return [
                t.number,
                fmt.format(t.createdAt),
                t.type,
                Number(t.totalAmount),
                Number(t.discountAmount),
                Number(t.tipAmount),
                m.cash,
                m.card,
                m.blik,
                t.paymentMethod === "ONLINE" ? Number(t.totalAmount) : 0,
                t.user?.fullName ?? "",
                t.refundOf?.number ?? "",
            ];
        }),
    };
}

/**
 * Rejestruje zwrot jako nowy, ujemny wpis REFUND w księdze (append-only).
 * Transakcja pierwotna pozostaje nietknięta, więc raport za dzień sprzedaży się nie zmienia —
 * korekta pojawia się w dniu zwrotu (i w kasetce, jeśli zwrot był gotówkowy).
 * Obsługuje zwroty częściowe. Płatności online zwracane są przez Stripe (z kluczem idempotencji).
 */
export async function refundTransaction(transactionId: string, reason?: string, options?: RefundOptions) {
    const adminUser = await assertPermission("ISSUE_REFUNDS");

    try {
        const outcome = await executeRefund({ transactionId, reason, options, actorUserId: adminUser.id });
        if ("error" in outcome) {
            return { error: outcome.error };
        }

        revalidatePath("/admin/transactions");
        revalidatePath("/admin/calendar");
        revalidatePath("/admin/reports");
        revalidatePath("/admin");
        revalidatePath("/profile/appointments");

        return {
            success: true,
            refundNumber: outcome.refundNumber,
            amount: outcome.amount,
            isFullRefund: outcome.isFullRefund,
            message: `Zarejestrowano zwrot ${outcome.amount.toFixed(2)} zł (${outcome.refundNumber}) do transakcji ${outcome.originalNumber}.`,
        };
    } catch (error) {
        console.error("Błąd podczas rejestracji zwrotu:", error);
        return { error: "Wystąpił błąd podczas rejestracji zwrotu." };
    }
}
