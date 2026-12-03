/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type Stripe from "stripe";

const tx: any = {
    transaction: { findUnique: vi.fn(), create: vi.fn() },
    reservation: { findUnique: vi.fn(), updateMany: vi.fn() },
    notification: { create: vi.fn() },
};

vi.mock("@/lib/prisma", () => ({
    prisma: {
        $transaction: vi.fn(async (cb: any) => cb(tx)),
        reservation: { updateMany: vi.fn(), findUnique: vi.fn() },
        subscriptionUsage: { deleteMany: vi.fn() },
    },
}));
vi.mock("@/lib/waitlist", () => ({ offerFreedReservationSlot: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/db/locks", () => ({ withAdvisoryLock: vi.fn(async (_k: string, cb: any) => cb(tx)) }));
vi.mock("@/lib/stripe", () => ({
    stripe: {
        paymentIntents: { retrieve: vi.fn().mockResolvedValue({ payment_method: { type: "blik" } }) },
        refunds: { create: vi.fn() },
    },
}));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/finance/staff-alerts", () => ({ notifyFinanceStaff: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/notifications/events", () => ({ notifyEvent: vi.fn().mockResolvedValue({ inApp: 2, email: "SENT" }) }));
vi.mock("@/lib/finance/ledger", async (orig) => ({
    ...(await orig<typeof import("@/lib/finance/ledger")>()),
    generateTransactionNumber: vi.fn(async (_db: unknown, prefix = "TRX") => `${prefix}-0001`),
}));

import { prisma } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { notifyFinanceStaff } from "@/lib/finance/staff-alerts";
import { notifyEvent } from "@/lib/notifications/events";
import { cancelExpiredCheckout, confirmOnlinePayment, CHECKOUT_SESSION_TTL_MS, PENDING_PAYMENT_HOLD_MS } from "@/lib/finance/online-payment";

const session = (over: Partial<Stripe.Checkout.Session> = {}) =>
    ({
        id: "cs_test_1",
        mode: "payment",
        payment_status: "paid",
        payment_intent: "pi_test_1",
        amount_total: 12000,
        metadata: { reservationId: "res_abc123", userId: "user_1" },
        ...over,
    }) as unknown as Stripe.Checkout.Session;

const reservation = {
    id: "res_abc123",
    userId: "user_1",
    barberId: "barber_1",
    status: "PENDING_PAYMENT",
    paymentStatus: "UNPAID",
    totalPrice: 120,
    services: [{ service: { name: "Strzyżenie" }, priceAtBooking: 120, listPrice: 150, discountAmount: 30, promotionId: "promo_1" }],
};

describe("confirmOnlinePayment", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        tx.transaction.findUnique.mockResolvedValue(null);
        tx.transaction.create.mockImplementation(async ({ data }: any) => ({ id: `tx_${data.number}`, ...data }));
    });

    it("potwierdza rezerwację PENDING_PAYMENT: barberId, PI, atrybucja promocji, numer z generatora, audyt", async () => {
        tx.reservation.findUnique.mockResolvedValue(reservation);
        tx.reservation.updateMany.mockResolvedValue({ count: 1 });

        const out = await confirmOnlinePayment(session(), "webhook");

        expect(out).toEqual({ status: "CONFIRMED", reservationId: "res_abc123", transactionNumber: "TRX-0001" });
        expect(tx.reservation.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "res_abc123", status: "PENDING_PAYMENT" } }));
        const data = tx.transaction.create.mock.calls[0][0].data;
        expect(data).toMatchObject({ barberId: "barber_1", stripePaymentIntentId: "pi_test_1", paymentType: "BLIK", totalAmount: 120, number: "TRX-0001" });
        expect(data.items.create[0]).toMatchObject({ listPrice: 150, discountAmount: 30, discountSource: "PROMOTION", promotionId: "promo_1" });
        expect(recordAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: "ONLINE_PAYMENT_CONFIRMED" }));
        expect(stripe.refunds.create).not.toHaveBeenCalled();
        expect(notifyEvent).toHaveBeenCalledWith("PAID", { reservationId: "res_abc123" });
    });

    it("idempotencja: PI już zaksięgowany → ALREADY_PAID bez drugiej transakcji", async () => {
        tx.transaction.findUnique.mockResolvedValueOnce({ number: "TRX-0099" });
        const out = await confirmOnlinePayment(session(), "success_page");
        expect(out).toEqual({ status: "ALREADY_PAID", reservationId: "res_abc123", transactionNumber: "TRX-0099" });
        expect(tx.transaction.create).not.toHaveBeenCalled();
        expect(notifyEvent).not.toHaveBeenCalled();
    });

    it("płatność po wygaśnięciu (CANCELLED) → zwrot w Stripe, wpłata + REFUND w księdze, alert dla personelu", async () => {
        tx.reservation.findUnique.mockResolvedValue({ ...reservation, status: "CANCELLED" });
        tx.reservation.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValue({ count: 1 });
        (stripe.refunds.create as any).mockResolvedValue({ id: "re_test_1" });

        const out = await confirmOnlinePayment(session(), "webhook");

        expect(out).toEqual({ status: "REFUNDED_LATE", reservationId: "res_abc123", refundId: "re_test_1" });
        expect(stripe.refunds.create).toHaveBeenCalledWith(
            expect.objectContaining({ payment_intent: "pi_test_1" }),
            { idempotencyKey: "late-payment-refund:pi_test_1" }
        );
        const created = tx.transaction.create.mock.calls.map((c: any) => c[0].data);
        expect(created).toHaveLength(2);
        expect(created[0]).toMatchObject({ type: "APPOINTMENT", totalAmount: 120, stripePaymentIntentId: "pi_test_1" });
        expect(created[0].reservationId).toBeUndefined();
        expect(created[1]).toMatchObject({ type: "REFUND", totalAmount: -120, refundOfId: "tx_TRX-0001", number: "RF-0001" });
        expect(notifyFinanceStaff).toHaveBeenCalledWith(tx, expect.objectContaining({ title: "Płatność po czasie — automatycznie zwrócono" }));
        expect(tx.notification.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ userId: "user_1", type: "CANCELLATION" }) }));
        expect(recordAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: "ONLINE_PAYMENT_LATE_REFUNDED" }));
    });

    it("druga wpłata za już opłaconą rezerwację → zwrot, status rezerwacji nietknięty", async () => {
        tx.reservation.findUnique.mockResolvedValue({ ...reservation, status: "CONFIRMED", paymentStatus: "PAID" });
        (stripe.refunds.create as any).mockResolvedValue({ id: "re_test_2" });
        const out = await confirmOnlinePayment(session({ payment_intent: "pi_second" } as any), "webhook");
        expect(out.status).toBe("REFUNDED_LATE");
        expect(tx.reservation.updateMany).toHaveBeenCalledTimes(1);
        expect(tx.reservation.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "res_abc123", paymentStatus: { not: "PAID" } } }));
    });

    it("nieudany zwrot → REFUND_FAILED, alert „NIEUDANY” i audyt, bez wpisów w księdze", async () => {
        tx.reservation.findUnique.mockResolvedValue({ ...reservation, status: "CANCELLED" });
        tx.reservation.updateMany.mockResolvedValue({ count: 0 });
        (stripe.refunds.create as any).mockRejectedValue(new Error("charge_already_refunded"));

        const out = await confirmOnlinePayment(session(), "webhook");

        expect(out).toMatchObject({ status: "REFUND_FAILED", error: "charge_already_refunded" });
        expect(tx.transaction.create).not.toHaveBeenCalled();
        expect(notifyFinanceStaff).toHaveBeenCalledWith(tx, expect.objectContaining({ title: expect.stringContaining("NIEUDANY") }));
        expect(recordAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: "ONLINE_PAYMENT_LATE_REFUND_FAILED" }));
    });

    it("ignoruje sesje nieopłacone i bez rezerwacji", async () => {
        expect((await confirmOnlinePayment(session({ payment_status: "unpaid" } as any), "webhook")).status).toBe("IGNORED");
        expect((await confirmOnlinePayment(session({ metadata: {} } as any), "webhook")).status).toBe("IGNORED");
        expect(tx.reservation.findUnique).not.toHaveBeenCalled();
    });
});

describe("checkout.session.expired", () => {
    beforeEach(() => vi.clearAllMocks());

    it("anuluje wyłącznie rezerwację w PENDING_PAYMENT", async () => {
        (prisma.reservation.updateMany as any).mockResolvedValue({ count: 1 });
        expect(await cancelExpiredCheckout(session({ payment_status: "unpaid" } as any))).toBe(true);
        expect(prisma.reservation.updateMany).toHaveBeenCalledWith(
            expect.objectContaining({ where: { id: "res_abc123", status: "PENDING_PAYMENT" }, data: expect.objectContaining({ status: "CANCELLED" }) })
        );
        expect((prisma as any).subscriptionUsage.deleteMany).toHaveBeenCalledWith({ where: { reservationId: "res_abc123" } });
    });

    it("zwolniony termin trafia do kolejki oczekujących", async () => {
        const slot = { barberId: "b1", startTime: new Date("2026-12-10T09:00:00Z"), endTime: new Date("2026-12-10T09:30:00Z") };
        (prisma.reservation.updateMany as any).mockResolvedValue({ count: 1 });
        (prisma.reservation.findUnique as any).mockResolvedValue(slot);
        await cancelExpiredCheckout(session({ payment_status: "unpaid" } as any));
        const { offerFreedReservationSlot } = await import("@/lib/waitlist");
        expect(offerFreedReservationSlot).toHaveBeenCalledWith(slot);
    });

    it("blokada terminu trwa dłużej niż sesja Stripe (≥ 30 min wymagane przez Stripe)", () => {
        expect(CHECKOUT_SESSION_TTL_MS).toBeGreaterThanOrEqual(30 * 60 * 1000);
        expect(PENDING_PAYMENT_HOLD_MS).toBeGreaterThan(CHECKOUT_SESSION_TTL_MS);
    });
});
