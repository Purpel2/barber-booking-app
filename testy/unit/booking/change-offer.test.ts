/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        barber: { findMany: vi.fn() },
        barberSchedule: { findMany: vi.fn() },
        barberDayOverride: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
        barberDayOff: { findMany: vi.fn() },
        reservation: { findMany: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
        reservationChangeOffer: { findUnique: vi.fn(), update: vi.fn() },
        $executeRaw: vi.fn(),
    };
    db.$transaction = vi.fn(async (fn: any) => fn(db));
    return { db, audit: vi.fn(), notify: vi.fn(), refund: vi.fn(), revert: vi.fn(), event: vi.fn() };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn(async () => ({ id: "u_admin", role: "ADMIN", customPermissions: [] })) }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: h.audit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const OPEN = Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i + 1, isOpen: i < 6, openMinute: 480, closeMinute: 1200 }));
vi.mock("@/lib/settings/opening-hours", async (orig) => ({ ...(await orig<any>()), getSalonOpeningHours: vi.fn(async () => OPEN) }));
vi.mock("@/lib/reservations/notify-change-offer", () => ({ notifyClientWithChangeOffer: h.notify }));
vi.mock("@/lib/finance/refund-core", () => ({ refundOnlineCancellation: h.refund }));
vi.mock("@/lib/membership/subscription-benefits", () => ({ revertSubscriptionUsage: h.revert }));
vi.mock("@/lib/notifications/events", () => ({ notifyEvent: h.event }));
vi.mock("@/lib/security/rate-limit", () => ({ clientIp: async () => "1.1.1.1", consumeRateLimit: async () => ({ allowed: true, retryAfterSeconds: 0 }), rateLimitKey: (...p: string[]) => p.join(":") }));

import { offerState } from "@/lib/reservations/change-offer";
import { hashOfferToken } from "@/lib/reservations/change-offer-server";
import { cancelByOfferAction } from "@/app/(site)/wizyta/actions";

beforeEach(() => {
    vi.clearAllMocks();
    h.db.$transaction.mockImplementation(async (fn: any) => fn(h.db));
});

describe("Propozycja zmiany terminu lub zwrotu dla klienta", () => {
    const snap = { status: "OPEN", snapshotStartTime: new Date("2099-12-01T16:00:00Z"), snapshotBarberId: "b1", expiresAt: new Date("2099-12-01T16:00:00Z") };
    const res = { status: "CONFIRMED", startTime: new Date("2099-12-01T16:00:00Z"), barberId: "b1" };
    const now = new Date("2099-11-30T10:00:00Z");
    it("ważna tylko przy niezmienionym terminie i barberze", () => {
        expect(offerState(snap, res, now)).toEqual({ kind: "OPEN" });
        expect(offerState(snap, { ...res, startTime: new Date("2099-12-02T10:00:00Z") }, now)).toEqual({ kind: "UPDATED_BY_SALON", cancelled: false, bySalon: false });
        expect(offerState({ ...snap, status: "SUPERSEDED" }, { ...res, startTime: new Date("2099-12-02T10:00:00Z") }, now)).toEqual({ kind: "UPDATED_BY_SALON", cancelled: false, bySalon: true });
        expect(offerState(snap, { ...res, status: "CANCELLED" }, now)).toMatchObject({ kind: "UPDATED_BY_SALON", cancelled: true });
        expect(offerState({ ...snap, status: "RESCHEDULED" }, res, now)).toEqual({ kind: "USED", resolution: "RESCHEDULED" });
        expect(offerState(snap, res, new Date("2099-12-01T16:00:00Z"))).toEqual({ kind: "EXPIRED" });
    });

    const token = "tok_abcdefghijklmnopqrstuvwxyz";
    const offerRow = (over: any = {}) => ({
        id: "o1",
        ...snap,
        reason: "Zmiana grafiku",
        reservation: { id: "r17", userId: "c1", status: "CONFIRMED", startTime: snap.snapshotStartTime, barberId: "b1", barber: { id: "b1", name: "Kuba" }, services: [], transaction: { paymentMethod: "ONLINE" }, ...over },
    });

    it("odwołanie przez link: bez kar, pełny zwrot, link zużyty", async () => {
        h.db.reservationChangeOffer.findUnique.mockResolvedValue(offerRow());
        h.db.reservation.updateMany.mockResolvedValue({ count: 1 });
        h.refund.mockResolvedValue({ status: "REFUNDED", amount: 90 });
        h.revert.mockResolvedValue(true);
        const out = await cancelByOfferAction(token);
        expect(out).toMatchObject({ success: true, message: expect.stringContaining("Zwrot 90,00 zł") });
        expect(h.db.reservationChangeOffer.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { tokenHash: hashOfferToken(token) } }));
        expect(h.db.reservation.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: "r17", startTime: snap.snapshotStartTime, barberId: "b1" }) }));
        expect(h.db.reservationChangeOffer.update).toHaveBeenCalledWith({ where: { id: "o1" }, data: { status: "CANCELLED", resolvedAt: expect.any(Date) } });
        expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "APPOINTMENT_CANCELLED_BY_OFFER", newValues: expect.objectContaining({ lateCancelPolicy: "WAIVED" }) }));
    });
    it("recepcja przepisała wizytę telefonicznie – link nie pozwala na zwrot ani zmianę", async () => {
        h.db.reservationChangeOffer.findUnique.mockResolvedValue(offerRow({ startTime: new Date("2099-12-03T09:00:00Z") }));
        const out = await cancelByOfferAction(token);
        expect(out).toMatchObject({ success: false, state: { kind: "UPDATED_BY_SALON" } });
        expect(h.db.reservation.updateMany).not.toHaveBeenCalled();
        expect(h.refund).not.toHaveBeenCalled();
    });
    it("wyścig: recepcja zmieniła wizytę w tej samej chwili (zapis warunkowy nic nie zmienił) – bez zwrotu", async () => {
        h.db.reservationChangeOffer.findUnique.mockResolvedValue(offerRow());
        h.db.reservation.updateMany.mockResolvedValue({ count: 0 });
        const out = await cancelByOfferAction(token);
        expect(out).toMatchObject({ success: false, state: { kind: "UPDATED_BY_SALON" } });
        expect(h.refund).not.toHaveBeenCalled();
    });
});
