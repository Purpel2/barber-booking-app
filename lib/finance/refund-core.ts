import type { PosPaymentType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withAdvisoryLock } from "@/lib/db/locks";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { POS_PAYMENT_METHODS, generateTransactionNumber, getRefundState, paymentLinesCreateInput, roundMoney } from "@/lib/finance/ledger";
import { issueStripeRefund } from "@/lib/finance/refund-actions";

export interface RefundOptions {
    amount?: number;
    method?: PosPaymentType;
    silent?: boolean;
}

export type RefundOutcome =
    | { success: true; userId: string | null; originalNumber: string; refundNumber: string; amount: number; isFullRefund: boolean; stripeRefundId: string | null }
    | { error: string };

/**
 * Wykonuje zwrot: nowy, ujemny wpis REFUND w księdze (bez zmiany transakcji pierwotnej), zwrot w Stripe dla płatności online
 * z kluczem idempotencji i wpis w dzienniku. Nie sprawdza uprawnień: wywołują go akcja administratora (ISSUE_REFUNDS)
 * i automatyczne zwroty przy odwołaniu (aktor null = system).
 */
export async function executeRefund(params: { transactionId: string; reason?: string; options?: RefundOptions; actorUserId: string | null }): Promise<RefundOutcome> {
    const { transactionId, reason, options, actorUserId } = params;
    const outcome = await withAdvisoryLock(`refund:${transactionId}`, async (db) => {
        const original = await db.transaction.findUnique({
            where: { id: transactionId },
            include: {
                reservation: true,
                payments: true,
                refunds: { select: { totalAmount: true } },
            },
        });

        if (!original) {
            return { error: "Transakcja nie istnieje w rejestrze." } as const;
        }
        if (original.type === "REFUND") {
            return { error: "Nie można zwrócić wpisu korygującego (REFUND)." } as const;
        }

        const totalAmount = Number(original.totalAmount);
        const state = getRefundState(totalAmount, original.refunds.map((r) => Number(r.totalAmount)));
        if (state.remaining <= 0) {
            return { error: "Ta transakcja została już w całości zwrócona." } as const;
        }

        const amount = roundMoney(options?.amount ?? state.remaining);
        if (!Number.isFinite(amount) || amount <= 0) {
            return { error: "Kwota zwrotu musi być większa od zera." } as const;
        }
        if (amount > state.remaining + 0.005) {
            return { error: `Maksymalna kwota do zwrotu to ${state.remaining.toFixed(2)} zł.` } as const;
        }

        const isOnline = original.paymentMethod === "ONLINE";
        const dominantMethod = [...original.payments].sort((a, b) => Number(b.amount) - Number(a.amount))[0]?.method;
        const method: PosPaymentType = isOnline
            ? "CARD"
            : options?.method ?? original.paymentType ?? dominantMethod ?? "CASH";

        if (!POS_PAYMENT_METHODS.includes(method)) {
            return { error: "Nieobsługiwana forma zwrotu." } as const;
        }

        let stripeRefundId: string | null = null;
        if (isOnline) {
            const stripeResult = await issueStripeRefund({
                transactionId: original.id,
                paymentIntentId: original.stripePaymentIntentId,
                legacyNotes: original.notes,
                alreadyRefunded: state.refunded,
                amount,
            });
            if ("error" in stripeResult) {
                return { error: stripeResult.error } as const;
            }
            stripeRefundId = stripeResult.refundId;
        }

        const isFullRefund = amount >= state.remaining - 0.005;
        const refundNumber = await generateTransactionNumber(db, "RF");
        const note = [reason?.trim(), stripeRefundId ? `Stripe: ${stripeRefundId}` : null]
            .filter(Boolean)
            .join(" · ") || "Zwrot zatwierdzony w salonie";

        const refundTx = await db.transaction.create({
            data: {
                number: refundNumber,
                userId: original.userId,
                totalAmount: -amount,
                discountAmount: 0,
                tipAmount: 0,
                paymentMethod: original.paymentMethod,
                paymentType: method,
                type: "REFUND",
                refundOfId: original.id,
                barberId: original.barberId,
                notes: `Zwrot do ${original.number}: ${note}`,
                payments: { create: paymentLinesCreateInput([{ method, amount }], -1) },
            },
        });

        if (isFullRefund && original.reservation) {
            const visitHappened =
                original.reservation.status === "COMPLETED" || original.reservation.status === "IN_PROGRESS";
            await db.reservation.update({
                where: { id: original.reservation.id },
                data: {
                    paymentStatus: "REFUNDED",
                    ...(visitHappened
                        ? {}
                        : { status: "CANCELLED", cancellationReason: `Zwrot środków za transakcję #${original.number}` }),
                },
            });
        }

        await recordAuditLog({
            tx: db,
            userId: actorUserId,
            action: "TRANSACTION_REFUND",
            entity: "Transaction",
            entityId: original.id,
            oldValues: {
                refundedBefore: state.refunded,
                remainingBefore: state.remaining,
                reservationStatus: original.reservation?.status ?? null,
                paymentStatus: original.reservation?.paymentStatus ?? null,
            },
            newValues: {
                refundTransactionId: refundTx.id,
                refundNumber,
                amount,
                method,
                isFullRefund,
                stripeRefundId,
            },
            reason: reason || (actorUserId ? "Zwrot zatwierdzony przez administratora" : "Automatyczny zwrot systemowy"),
        });

        return {
            success: true,
            userId: original.userId,
            originalNumber: original.number,
            refundNumber,
            amount,
            isFullRefund,
            stripeRefundId,
        } as const;
    });

    if ("error" in outcome) return { error: outcome.error ?? "Nie udało się zarejestrować zwrotu." };

    if (!options?.silent && outcome.userId) {
            await prisma.notification
                .create({
                    data: {
                        userId: outcome.userId,
                        title: outcome.isFullRefund ? "Zwrot płatności zatwierdzony" : "Częściowy zwrot płatności",
                        message: `Zwrot ${outcome.amount.toFixed(2)} zł do transakcji ${outcome.originalNumber} został zarejestrowany.${outcome.stripeRefundId ? ` (Stripe: ${outcome.stripeRefundId})` : ""}`,
                        type: "ANNOUNCEMENT",
                        linkUrl: "/profile/appointments",
                    },
                })
                .catch((err) => console.error("Błąd powiadomienia o zwrocie:", err));
    }
    return outcome;
}

/** Ostatnia opłacona online transakcja wizyty z kwotą do zwrotu (null = nic do zwrotu). */
export async function findRefundableOnlineTransaction(reservationId: string): Promise<{ id: string; remaining: number } | null> {
    const tx = await prisma.transaction.findFirst({
        where: { reservationId, type: "APPOINTMENT", paymentMethod: "ONLINE" },
        orderBy: { createdAt: "desc" },
        select: { id: true, totalAmount: true, refunds: { select: { totalAmount: true } } },
    });
    if (!tx) return null;
    const state = getRefundState(Number(tx.totalAmount), tx.refunds.map((r) => Number(r.totalAmount)));
    return state.remaining > 0.005 ? { id: tx.id, remaining: state.remaining } : null;
}

export type CancellationRefund = { status: "REFUNDED"; amount: number } | { status: "FAILED"; amount: number; error: string } | { status: "NONE" };

/**
 * Automatyczny pełny zwrot płatności online przy odwołaniu wizyty (przez klienta z wyprzedzeniem ≥ minCancelHours albo przez salon).
 * Nieudany zwrot nie cofa odwołania: personel finansowy dostaje alert do ręcznej obsługi.
 */
export async function refundOnlineCancellation(params: { reservationId: string; reason: string; actorUserId: string | null }): Promise<CancellationRefund> {
    const refundable = await findRefundableOnlineTransaction(params.reservationId);
    if (!refundable) return { status: "NONE" };
    try {
        const res = await executeRefund({ transactionId: refundable.id, reason: params.reason, options: { silent: true }, actorUserId: params.actorUserId });
        if ("success" in res) return { status: "REFUNDED", amount: res.amount };
        throw new Error(res.error);
    } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        const { notifyFinanceStaff } = await import("@/lib/finance/staff-alerts");
        await notifyFinanceStaff(prisma, {
            title: "Automatyczny zwrot po odwołaniu NIEUDANY",
            message: `Wizyta #${params.reservationId.slice(-6).toUpperCase()} została odwołana, ale zwrot ${refundable.remaining.toFixed(2)} zł nie powiódł się (${error}). Wykonaj zwrot ręcznie w Transakcjach.`,
        }).catch(() => undefined);
        return { status: "FAILED", amount: refundable.remaining, error };
    }
}
