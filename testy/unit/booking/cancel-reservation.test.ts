/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        reservation: { findFirst: vi.fn(), updateMany: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
        user: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
        salonSettings: { findUnique: vi.fn() },
        notification: { create: vi.fn().mockResolvedValue({}) },
        auditLog: { create: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
    };
    db.$transaction = vi.fn(async (cb: any) => cb(db));
    const supabase = { auth: { getUser: vi.fn() } };
    const refund = vi.fn();
    const notifyEvent = vi.fn();
    return { db, supabase, refund, notifyEvent };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => ({ get: () => null }) }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn(async () => h.supabase) }));
vi.mock("@/lib/stripe", () => ({ stripe: { refunds: { create: vi.fn() } } }));
vi.mock("@/lib/finance/refund-core", () => ({ refundOnlineCancellation: h.refund }));
vi.mock("@/lib/notifications/events", () => ({ notifyEvent: h.notifyEvent }));
vi.mock("@/lib/membership/subscription-benefits", () => ({ revertSubscriptionUsage: vi.fn(), getSubscriptionBenefitBalance: vi.fn() }));
vi.mock("@/lib/waitlist", () => ({ notifyWaitlistOnSlotFreed: vi.fn() }));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn(async () => ({ id: "admin_1", role: "ADMIN" })) }));

import { cancelReservation, previewCancellationAction } from "@/app/(site)/profile/actions";

const inMinutes = (m: number) => new Date(Date.now() + m * 60_000);

beforeEach(() => {
    vi.clearAllMocks();
    h.supabase.auth.getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    h.db.salonSettings.findUnique.mockResolvedValue({ minCancelHours: 1, maxNoShowStrikes: 3, autoUnblockOnClear: true });
    h.db.reservation.updateMany.mockResolvedValue({ count: 1 });
    h.refund.mockResolvedValue({ status: "REFUNDED", amount: 120 });
});

describe("Odwołanie wizyty przez klienta (cancelReservation)", () => {
    it("w terminie: zwrot, bez zmian licznika odwołań", async () => {
        h.db.reservation.findFirst.mockResolvedValue({ id: "r1", startTime: inMinutes(180), endTime: inMinutes(225), barberId: "b1", status: "CONFIRMED" });
        const res = await cancelReservation("r1");
        expect(res).toMatchObject({ success: true, lateCancel: "ON_TIME", refund: "REFUNDED" });
        expect(h.db.user.update).not.toHaveBeenCalled();
        expect(h.refund).toHaveBeenCalled();
    });
    it("pierwsze po terminie: wybaczone (licznik +1, bez ostrzeżenia), pełny zwrot", async () => {
        h.db.reservation.findFirst.mockResolvedValue({ id: "r1", startTime: inMinutes(30), endTime: inMinutes(75), barberId: "b1", status: "CONFIRMED" });
        h.db.user.findUnique.mockResolvedValue({ lateCancelCount: 0, noShowCount: 0, noShowBypass: false, isBlocked: false });
        const res = await cancelReservation("r1");
        expect(res).toMatchObject({ success: true, lateCancel: "FORGIVEN", refund: "REFUNDED" });
        const data = h.db.user.update.mock.calls[0][0].data;
        expect(data).toMatchObject({ lateCancelCount: { increment: 1 } });
        expect(data.noShowCount).toBeUndefined();
        expect(h.refund).toHaveBeenCalledWith(expect.objectContaining({ reservationId: "r1" }));
    });
    it("kolejne po terminie: ostrzeżenie + powiadomienie, nadal pełny zwrot; przy limicie blokada", async () => {
        h.db.reservation.findFirst.mockResolvedValue({ id: "r1", startTime: inMinutes(30), endTime: inMinutes(75), barberId: "b1", status: "CONFIRMED" });
        h.db.user.findUnique.mockResolvedValue({ lateCancelCount: 1, noShowCount: 2, noShowBypass: false, isBlocked: false });
        const res = await cancelReservation("r1");
        expect(res).toMatchObject({ success: true, lateCancel: "STRIKE", refund: "REFUNDED" });
        expect(res.message).toMatch(/Naliczono ostrzeżenie \(3\/3\)/);
        expect(h.db.user.update.mock.calls[0][0].data).toMatchObject({ noShowCount: 3, isBlocked: true, lateCancelCount: { increment: 1 } });
        expect(h.db.notification.create).toHaveBeenCalledWith({ data: expect.objectContaining({ title: expect.stringMatching(/zablokowane/) }) });
        expect(h.refund).toHaveBeenCalled();
    });
    it("po rozpoczęciu wizyty odwołanie online jest niemożliwe", async () => {
        h.db.reservation.findFirst.mockResolvedValue({ id: "r1", startTime: inMinutes(-5), endTime: inMinutes(40), barberId: "b1", status: "CONFIRMED" });
        expect(await cancelReservation("r1")).toMatchObject({ success: false });
        expect(h.db.reservation.updateMany).not.toHaveBeenCalled();
    });
    it("podgląd = wykonanie (komunikat dla okna potwierdzenia)", async () => {
        h.db.reservation.findFirst.mockResolvedValue({ startTime: inMinutes(20), paymentMethod: "ONLINE", paymentStatus: "PAID" });
        h.db.user.findUnique.mockResolvedValue({ lateCancelCount: 2, noShowBypass: false });
        const p = await previewCancellationAction("r1");
        expect(p).toMatchObject({ success: true, outcome: "STRIKE", paidOnline: true });
        expect(p.notice).toMatch(/ostrzeżenie/);
    });
});
