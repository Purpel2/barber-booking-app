import type Stripe from "stripe";
import type { PosPaymentType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { withAdvisoryLock } from "@/lib/db/locks";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { generateTransactionNumber, paymentLinesCreateInput, roundMoney, singlePaymentLinesCreateInput } from "@/lib/finance/ledger";
import { notifyFinanceStaff } from "@/lib/finance/staff-alerts";
import { notifyEvent } from "@/lib/notifications/events";
import { linkStripeCustomer } from "@/lib/finance/stripe-documents";

export type OnlinePaymentOutcome =
    | { status: "CONFIRMED"; reservationId: string; transactionNumber: string }
    | { status: "ALREADY_PAID"; reservationId: string; transactionNumber: string | null }
    | { status: "REFUNDED_LATE"; reservationId: string; refundId: string }
    | { status: "REFUND_FAILED"; reservationId: string; error: string }
    | { status: "IGNORED"; reason: string };

const idOf = (v: unknown): string | null =>
    typeof v === "string" ? v : v && typeof v === "object" && "id" in v ? String((v as { id: unknown }).id) : null;

/**
 * Forma płatności do księgi (PosPaymentType ma tylko CASH / CARD / BLIK; Przelewy24 i karty → CARD)
 * oraz adres potwierdzenia Stripe (receipt_url ostatniego obciążenia).
 */
async function resolvePaymentDetails(paymentIntentId: string | null): Promise<{ paymentType: PosPaymentType; receiptUrl: string | null }> {
    if (!paymentIntentId) return { paymentType: "CARD", receiptUrl: null };
    try {
        const pi = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["payment_method", "latest_charge"] });
        const pm = pi.payment_method && typeof pi.payment_method === "object" ? pi.payment_method.type : null;
        const charge = pi.latest_charge && typeof pi.latest_charge === "object" ? pi.latest_charge : null;
        return { paymentType: pm === "blik" ? "BLIK" : "CARD", receiptUrl: charge?.receipt_url ?? null };
    } catch {
        return { paymentType: "CARD", receiptUrl: null };
    }
}

/**
 * Potwierdza płatność online za wizytę z sesji Stripe Checkout (webhook albo strona sukcesu), raz na sesję.
 * Rezerwacja czekająca na płatność zostaje potwierdzona i zapisana w księdze; płatność po wygaśnięciu jest zwracana.
 */
export async function confirmOnlinePayment(
    session: Stripe.Checkout.Session,
    source: "webhook" | "success_page"
): Promise<OnlinePaymentOutcome> {
    const reservationId = session.metadata?.reservationId;
    if (!reservationId) return { status: "IGNORED", reason: "Sesja bez reservationId w metadata." };
    if (session.mode !== "payment") return { status: "IGNORED", reason: "Sesja nie dotyczy płatności za wizytę." };
    if (session.payment_status !== "paid") return { status: "IGNORED", reason: `Status płatności: ${session.payment_status}.` };

    const paymentIntentId = idOf(session.payment_intent);
    const amountPaid = roundMoney((session.amount_total ?? 0) / 100);
    const { paymentType, receiptUrl } = await resolvePaymentDetails(paymentIntentId);
    const note = `Stripe Session: ${session.id} | PI: ${paymentIntentId ?? "brak"} | ${source === "webhook" ? "webhook" : "strona potwierdzenia"}`;

    const result = await withAdvisoryLock(`online_payment:${reservationId}`, async (tx) => {
        if (paymentIntentId) {
            const booked = await tx.transaction.findUnique({ where: { stripePaymentIntentId: paymentIntentId }, select: { number: true } });
            if (booked) return { kind: "already" as const, transactionNumber: booked.number };
        }

        const reservation = await tx.reservation.findUnique({
            where: { id: reservationId },
            include: { services: { include: { service: { select: { name: true } } } }, transaction: { select: { number: true } } },
        });
        if (!reservation) return { kind: "late" as const, reservation: null };
        if (reservation.paymentStatus === "PAID") return { kind: "late" as const, reservation };

        const confirmed = await tx.reservation.updateMany({
            where: { id: reservationId, status: "PENDING_PAYMENT" },
            data: { status: "CONFIRMED", paymentStatus: "PAID", paymentExpiresAt: null },
        });
        if (confirmed.count === 0) return { kind: "late" as const, reservation };

        const total = amountPaid > 0 ? amountPaid : roundMoney(Number(reservation.totalPrice));
        if (Math.abs(total - Number(reservation.totalPrice)) > 0.009) {
            console.warn(`[online-payment] Kwota Stripe ${total} ≠ cena rezerwacji ${Number(reservation.totalPrice)} (${reservationId}).`);
        }
        const number = await generateTransactionNumber(tx);
        await tx.transaction.create({
            data: {
                number,
                userId: reservation.userId,
                totalAmount: total,
                discountAmount: 0,
                tipAmount: 0,
                paymentMethod: "ONLINE",
                paymentType,
                type: "APPOINTMENT",
                reservationId: reservation.id,
                barberId: reservation.barberId,
                stripePaymentIntentId: paymentIntentId,
                receiptUrl,
                notes: note,
                payments: { create: singlePaymentLinesCreateInput(paymentType, total) },
                items: {
                    create: reservation.services.map((s) => ({
                        serviceName: s.service.name,
                        quantity: 1,
                        unitPrice: s.priceAtBooking,
                        totalPrice: s.priceAtBooking,
                        listPrice: s.listPrice ?? s.priceAtBooking,
                        discountAmount: s.discountAmount,
                        discountSource: s.promotionId ? ("PROMOTION" as const) : null,
                        promotionId: s.promotionId,
                    })),
                },
            },
        });
        await recordAuditLog({
            tx,
            userId: null,
            action: "ONLINE_PAYMENT_CONFIRMED",
            entity: "Reservation",
            entityId: reservation.id,
            newValues: { transactionNumber: number, amount: total, paymentType, paymentIntentId, sessionId: session.id, source },
            reason: "Płatność online potwierdzona przez Stripe",
        });
        return { kind: "confirmed" as const, transactionNumber: number };
    });

    if (result.kind === "confirmed") {
        await linkStripeCustomer(session.metadata?.userId, session.customer);
        await notifyEvent("PAID", { reservationId });
        return { status: "CONFIRMED", reservationId, transactionNumber: result.transactionNumber };
    }
    if (result.kind === "already") return { status: "ALREADY_PAID", reservationId, transactionNumber: result.transactionNumber };
    return refundLatePayment({ session, reservationId, paymentIntentId, amountPaid, paymentType, reservation: result.reservation });
}

/** Płatność za rezerwację, która nie czeka już na wpłatę (wygasła / anulowana / usunięta): zwrot + księga + alert. */
async function refundLatePayment(params: {
    session: Stripe.Checkout.Session;
    reservationId: string;
    paymentIntentId: string | null;
    amountPaid: number;
    paymentType: PosPaymentType;
    reservation: { userId: string; barberId: string; status: string } | null;
}): Promise<OnlinePaymentOutcome> {
    const { session, reservationId, paymentIntentId, amountPaid, paymentType, reservation } = params;
    const who = `rezerwacja #${reservationId.slice(-6).toUpperCase()}`;

    if (!paymentIntentId || amountPaid <= 0) {
        await notifyFinanceStaff(prisma, {
            title: "Płatność po czasie – zwrot wymaga ręcznej obsługi",
            message: `Stripe zgłosił płatność za ${who} (status: ${reservation?.status ?? "brak rezerwacji"}), ale bez identyfikatora płatności. Sprawdź sesję ${session.id} w panelu Stripe.`,
        });
        return { status: "REFUND_FAILED", reservationId, error: "Brak PaymentIntent." };
    }

    let refund: Stripe.Refund;
    try {
        refund = await stripe.refunds.create(
            { payment_intent: paymentIntentId, reason: "requested_by_customer", metadata: { reservationId, kind: "late_payment" } },
            { idempotencyKey: `late-payment-refund:${paymentIntentId}` }
        );
    } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        await prisma.$transaction(async (tx) => {
            await notifyFinanceStaff(tx, {
                title: "Płatność po czasie – automatyczny zwrot NIEUDANY",
                message: `Klient zapłacił ${amountPaid.toFixed(2)} zł za ${who}, której termin wygasł. Zwrot w Stripe nie powiódł się (${error}). Wykonaj zwrot ręcznie.`,
            });
            await recordAuditLog({
                tx,
                userId: null,
                action: "ONLINE_PAYMENT_LATE_REFUND_FAILED",
                entity: "Reservation",
                entityId: reservationId,
                newValues: { paymentIntentId, amount: amountPaid, error },
            });
        });
        return { status: "REFUND_FAILED", reservationId, error };
    }

    await withAdvisoryLock(`online_payment:${reservationId}`, async (tx) => {
        const existing = await tx.transaction.findUnique({ where: { stripePaymentIntentId: paymentIntentId }, select: { id: true } });
        if (existing) return;
        const paidNumber = await generateTransactionNumber(tx);
        const paid = await tx.transaction.create({
            data: {
                number: paidNumber,
                userId: reservation?.userId ?? session.metadata?.userId ?? null,
                totalAmount: amountPaid,
                paymentMethod: "ONLINE",
                paymentType,
                type: "APPOINTMENT",
                barberId: reservation?.barberId ?? null,
                stripePaymentIntentId: paymentIntentId,
                notes: `Płatność po czasie za ${who} | Stripe Session: ${session.id} | PI: ${paymentIntentId}`,
                payments: { create: singlePaymentLinesCreateInput(paymentType, amountPaid) },
            },
        });
        const refundNumber = await generateTransactionNumber(tx, "RF");
        await tx.transaction.create({
            data: {
                number: refundNumber,
                userId: paid.userId,
                totalAmount: -amountPaid,
                paymentMethod: "ONLINE",
                paymentType,
                type: "REFUND",
                refundOfId: paid.id,
                barberId: paid.barberId,
                notes: `Zwrot do ${paidNumber}: automatyczny zwrot płatności po czasie · Stripe: ${refund.id}`,
                payments: { create: paymentLinesCreateInput([{ method: paymentType, amount: amountPaid }], -1) },
            },
        });
        if (reservation) {
            await tx.reservation.updateMany({ where: { id: reservationId, paymentStatus: { not: "PAID" } }, data: { paymentStatus: "REFUNDED" } });
        }
        await recordAuditLog({
            tx,
            userId: null,
            action: "ONLINE_PAYMENT_LATE_REFUNDED",
            entity: "Reservation",
            entityId: reservationId,
            newValues: { paidNumber, refundNumber, amount: amountPaid, paymentIntentId, refundId: refund.id, reservationStatus: reservation?.status ?? null },
            reason: "Płatność wpłynęła po wygaśnięciu rezerwacji",
        });
        await notifyFinanceStaff(tx, {
            title: "Płatność po czasie – automatycznie zwrócono",
            message: `${amountPaid.toFixed(2)} zł za ${who} wpłynęło po wygaśnięciu terminu i zostało zwrócone (${refundNumber}).`,
        });
        if (paid.userId) {
            await tx.notification.create({
                data: {
                    userId: paid.userId,
                    title: "Zwrot płatności",
                    message: "Płatność wpłynęła po wygaśnięciu rezerwacji, więc termin nie został potwierdzony. Pieniądze wracają na Twoje konto (zwykle 5–10 dni roboczych). Wybierz nowy termin.",
                    type: "PAYMENT",
                    linkUrl: "/reservations",
                },
            });
        }
    });
    return { status: "REFUNDED_LATE", reservationId, refundId: refund.id };
}

/** checkout.session.expired: zwalnia termin rezerwacji, która nadal czeka na płatność. */
export async function cancelExpiredCheckout(session: Stripe.Checkout.Session): Promise<boolean> {
    const reservationId = session.metadata?.reservationId;
    if (!reservationId || session.mode !== "payment") return false;
    const res = await prisma.reservation.updateMany({
        where: { id: reservationId, status: "PENDING_PAYMENT" },
        data: { status: "CANCELLED", cancellationReason: "Sesja płatności Stripe wygasła bez wpłaty." },
    });
    if (res.count > 0) {
        await prisma.subscriptionUsage.deleteMany({ where: { reservationId } });
        const r = await prisma.reservation.findUnique({ where: { id: reservationId }, select: { barberId: true, startTime: true, endTime: true, userId: true } });
        if (r) {
            const [{ unpaidCancellationNotice }, { notifyUser }] = await Promise.all([
                import("@/lib/reservations/pending-expiration"),
                import("@/lib/notifications/notify-user"),
            ]);
            await notifyUser(r.userId, unpaidCancellationNotice(r));
            const { offerFreedReservationSlot } = await import("@/lib/waitlist");
            await offerFreedReservationSlot(r);
        }
    }
    return res.count > 0;
}

export const CHECKOUT_SESSION_TTL_MS = 31 * 60 * 1000;
export const PENDING_PAYMENT_HOLD_MS = CHECKOUT_SESSION_TTL_MS + 5 * 60 * 1000;
