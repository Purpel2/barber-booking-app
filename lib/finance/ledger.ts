import type { Prisma, PosPaymentType } from "@prisma/client";
import { format } from "date-fns";

export const POS_PAYMENT_METHODS = ["CASH", "CARD", "BLIK"] as const satisfies readonly PosPaymentType[];

export interface PaymentLineInput {
    method: PosPaymentType;
    amount: number;
}

export type PaymentLinesResult =
    | { ok: true; lines: PaymentLineInput[] }
    | { ok: false; error: string };

/** Zaokrąglenie do groszy odporne na błędy zmiennoprzecinkowe. */
export function roundMoney(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Waliduje i normalizuje linie płatności dla kwoty `total` (>= 0):
 * - odrzuca nieznane metody i kwoty ujemne,
 * - pomija linie zerowe, scala powtórzone metody,
 * - wymaga, aby suma == total (tolerancja 1 gr).
 * Dla `total === 0` (np. darmowa wizyta VIP) zwraca pustą listę linii.
 */
export function normalizePaymentLines(raw: PaymentLineInput[] | undefined, total: number): PaymentLinesResult {
    const target = roundMoney(total);
    if (target < 0) {
        return { ok: false, error: "Kwota transakcji nie może być ujemna." };
    }

    const merged = new Map<PosPaymentType, number>();
    for (const line of raw ?? []) {
        if (!POS_PAYMENT_METHODS.includes(line.method)) {
            return { ok: false, error: `Nieobsługiwana forma płatności: ${String(line.method)}.` };
        }
        const amount = roundMoney(Number(line.amount));
        if (!Number.isFinite(amount) || amount < 0) {
            return { ok: false, error: "Kwota płatności musi być liczbą nieujemną." };
        }
        if (amount === 0) continue;
        merged.set(line.method, roundMoney((merged.get(line.method) ?? 0) + amount));
    }

    const lines = POS_PAYMENT_METHODS.filter((m) => merged.has(m)).map((method) => ({
        method,
        amount: merged.get(method)!,
    }));

    if (target === 0) {
        return { ok: true, lines: [] };
    }

    const sum = roundMoney(lines.reduce((acc, l) => acc + l.amount, 0));
    if (Math.abs(sum - target) > 0.005) {
        return {
            ok: false,
            error: `Suma płatności (${sum.toFixed(2)} zł) musi być równa kwocie do zapłaty (${target.toFixed(2)} zł).`,
        };
    }

    return { ok: true, lines };
}

/** Pojedyncza forma płatności (zgodność wsteczna `Transaction.paymentType`); NULL = split. */
export function resolveSinglePaymentType(lines: PaymentLineInput[]): PosPaymentType | null {
    return lines.length === 1 ? lines[0].method : null;
}

/** Zagnieżdżony `create` linii płatności. `sign = -1` dla zwrotów. */
export function paymentLinesCreateInput(
    lines: PaymentLineInput[],
    sign: 1 | -1 = 1
): Prisma.TransactionPaymentCreateWithoutTransactionInput[] {
    return lines.map((l) => ({ method: l.method, amount: roundMoney(l.amount * sign) }));
}

/** Numer dokumentu w księdze. */
export async function generateTransactionNumber(
    db: Prisma.TransactionClient,
    prefix: "TRX" | "RF" = "TRX"
): Promise<string> {
    const count = await db.transaction.count();
    const dateStr = format(new Date(), "yyyyMMdd");
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `${prefix}-${dateStr}-${String(count + 1).padStart(4, "0")}-${rand}`;
}

export interface LedgerPaymentRow {
    method: PosPaymentType;
    amount: Prisma.Decimal | number;
}

export interface PaymentBreakdown {
    cash: number;
    card: number;
    blik: number;
}

/** Sumuje linie płatności per metoda (kwoty REFUND są ujemne, więc odejmują się automatycznie). */
export function sumPaymentsByMethod(rows: LedgerPaymentRow[]): PaymentBreakdown {
    const out: PaymentBreakdown = { cash: 0, card: 0, blik: 0 };
    for (const r of rows) {
        const amt = Number(r.amount);
        if (r.method === "CASH") out.cash += amt;
        else if (r.method === "CARD") out.card += amt;
        else if (r.method === "BLIK") out.blik += amt;
    }
    return { cash: roundMoney(out.cash), card: roundMoney(out.card), blik: roundMoney(out.blik) };
}

export type RefundState = "NONE" | "PARTIAL" | "FULL";

/** Stan zwrotu transakcji na podstawie sumy powiązanych wpisów REFUND (ujemnych). */
export function getRefundState(totalAmount: number, refundTotals: number[]): { state: RefundState; refunded: number; remaining: number } {
    const refunded = roundMoney(refundTotals.reduce((acc, v) => acc + Math.abs(Number(v)), 0));
    const remaining = roundMoney(Math.max(0, totalAmount - refunded));
    const state: RefundState = refunded <= 0 ? "NONE" : remaining <= 0 ? "FULL" : "PARTIAL";
    return { state, refunded, remaining };
}

/** Linie płatności dla transakcji jednoskładnikowej (online / POS / historyczne ścieżki). */
export function singlePaymentLinesCreateInput(
    method: PosPaymentType,
    amount: Prisma.Decimal | number
): Prisma.TransactionPaymentCreateWithoutTransactionInput[] {
    const value = roundMoney(Number(amount));
    return value > 0 ? paymentLinesCreateInput([{ method, amount: value }]) : [];
}
