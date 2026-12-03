/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        salonSettings: { findUnique: vi.fn() },
        reservation: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
        reservationService: { deleteMany: vi.fn(), createMany: vi.fn() },
        user: { update: vi.fn() },
        notificationDeliveryLog: { create: vi.fn() },
        barber: { findMany: vi.fn() },
        barberDayOff: { findMany: vi.fn() },
        barberSubstitution: { findMany: vi.fn() },
        barberDayOverride: { findMany: vi.fn() },
        barberSchedule: { findMany: vi.fn() },
        salonHoliday: { findMany: vi.fn() },
        timeSlotBlock: { findMany: vi.fn() },
        service: { findMany: vi.fn() },
    };
    db.$transaction = vi.fn(async (fn: any) => fn(db));
    db.$executeRaw = vi.fn();
    return { db, sendEmail: vi.fn(), actor: { current: { id: "u_admin", role: "ADMIN", customPermissions: [] } as any }, audit: vi.fn(), schedule: vi.fn(), blocked: vi.fn() };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/notifications/email-dispatcher", () => ({ sendEmail: h.sendEmail }));
vi.mock("@/lib/settings/public-settings", () => ({ getPublicSalonProfile: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/marketing/audiences", () => ({ ensureUnsubscribeToken: vi.fn().mockResolvedValue("tok") }));
vi.mock("@/lib/marketing/campaign-queue", () => ({ marketingEmailHeaders: () => ({}) }));
const OPEN = Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i + 1, isOpen: true, openMinute: 420, closeMinute: 1260 }));
vi.mock("@/lib/settings/opening-hours", async (orig) => ({ ...(await orig<any>()), getSalonOpeningHours: vi.fn(async () => OPEN) }));
vi.mock("@/lib/auth/permissions", () => ({ assertStaffOrAdmin: vi.fn(async () => h.actor.current), assertPermission: vi.fn(async () => h.actor.current) }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: h.audit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/promotions", () => ({ getActiveServicePromotions: vi.fn().mockResolvedValue([]), calculateServicePrice: (s: any) => ({ basePrice: s.price }) }));
vi.mock("@/lib/staff/schedules", async (orig) => ({ ...(await orig<any>()), getBarberDailySchedule: h.schedule }));
vi.mock("@/lib/calendar/blocked-slots", async (orig) => ({ ...(await orig<any>()), getBlockedRangesForTarget: h.blocked }));

import { planServiceChange, servicesDueAtCheckout } from "@/lib/reservations/service-change";
import { changeReservationServicesAction } from "@/app/admin/calendar/service-change-actions";

beforeEach(() => vi.clearAllMocks());

describe("Zmiana usług wizyty przy fotelu", () => {
    const current = [{ id: "l1", serviceId: "cut", priceAtBooking: 60, duration: 30, bufferTime: 15 }];
    const beard = { serviceId: "beard", name: "Broda", listPrice: 40, discountAmount: 0, promotionId: null, promotionName: null, finalPrice: 40, duration: 20, bufferTime: 10 };
    it("dodanie brody: cena zamrożona + nowa linia, jeden bufor", () => {
        const p = planServiceChange({ current, newServiceIds: ["cut", "beard"], quotedNew: [beard], prepaidOnline: 0 });
        expect(p).toMatchObject({ keepLineIds: ["l1"], removeLineIds: [], totalPrice: 100, priceDelta: 40, blockMinutes: 65, toCollect: 0 });
    });
    it("opłacone online: dopłata przy kasie, bez zejścia poniżej przedpłaty", () => {
        expect(planServiceChange({ current, newServiceIds: ["cut", "beard"], quotedNew: [beard], prepaidOnline: 60 })).toMatchObject({ toCollect: 40 });
        const cheaper = { ...beard, serviceId: "quick", finalPrice: 30 };
        expect(planServiceChange({ current, newServiceIds: ["quick"], quotedNew: [cheaper], prepaidOnline: 60 })).toHaveProperty("error");
        expect(planServiceChange({ current, newServiceIds: ["cut"], quotedNew: [], prepaidOnline: 0 })).toEqual({ error: "Nie wprowadzono zmian." });
        expect(servicesDueAtCheckout(100, 60)).toBe(40);
        expect(servicesDueAtCheckout(100, 0)).toBe(100);
        expect(servicesDueAtCheckout(60, 60)).toBe(0);
    });

    const reservation = {
        id: "res1",
        status: "IN_PROGRESS",
        userId: "u1",
        barberId: "b1",
        startTime: new Date("2026-12-01T09:00:00Z"),
        endTime: new Date("2026-12-01T09:45:00Z"),
        services: [{ id: "l1", serviceId: "cut", priceAtBooking: 60, duration: 30, bufferTime: 15 }],
        transaction: null,
    };
    const services = [
        { id: "cut", name: "Strzyżenie", category: "HAIR", price: 60, duration: 30, bufferTime: 15, isActive: true, isAddon: false, addonFor: [], barbers: [], barberOverrides: [] },
        { id: "beard", name: "Broda", category: "BEARD", price: 40, duration: 20, bufferTime: 10, isActive: true, isAddon: false, addonFor: [], barbers: [], barberOverrides: [] },
    ];
    const setup = () => {
        h.db.reservation.findUnique.mockResolvedValue(reservation);
        h.db.service.findMany.mockResolvedValue(services);
        h.schedule.mockResolvedValue({ workHours: { startMinute: 540, endMinute: 1080 }, breaks: [], partialDayOffRanges: [], isDayOff: false });
        h.blocked.mockResolvedValue({ isHoliday: false, holidayName: null, blockedRanges: [] });
    };
    it("kolizja z następną wizytą blokuje zapis", async () => {
        setup();
        h.db.reservation.findFirst.mockResolvedValue({ startTime: new Date("2026-12-01T09:50:00Z"), user: { fullName: "Ola" } });
        const res = await changeReservationServicesAction("res1", ["cut", "beard"]);
        expect(res.code).toBe("CONFLICT");
        expect(h.db.reservationService.createMany).not.toHaveBeenCalled();
    });
    it("wyjście poza grafik wymaga potwierdzenia, potem zapis linii, końca i kwoty", async () => {
        setup();
        h.schedule.mockResolvedValue({ workHours: { startMinute: 540, endMinute: 645 }, breaks: [], partialDayOffRanges: [], isDayOff: false });
        h.db.reservation.findFirst.mockResolvedValue(null);
        const first = await changeReservationServicesAction("res1", ["cut", "beard"]);
        expect(first.code).toBe("OVERRUN");
        const ok = await changeReservationServicesAction("res1", ["cut", "beard"], { confirmOverrun: true });
        expect(ok.success).toBe(true);
        expect(h.db.reservationService.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ reservationId: "res1", serviceId: "beard", priceAtBooking: 40 })] });
        expect(h.db.reservation.update).toHaveBeenCalledWith({ where: { id: "res1" }, data: { endTime: new Date("2026-12-01T10:05:00Z"), totalPrice: 100 } });
        expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "RESERVATION_SERVICES_CHANGED" }));
    });
    it("barber nie zmieni cudzej wizyty; rozliczonej w kasie nie da się zmienić", async () => {
        setup();
        h.actor.current = { id: "u_b2", role: "STAFF", barber: { id: "b2" }, customPermissions: ["MANAGE_APPOINTMENTS"], staffRole: { permissions: ["MANAGE_APPOINTMENTS"] } };
        expect((await changeReservationServicesAction("res1", ["cut", "beard"])).error).toMatch(/własnych wizytach/);
        h.actor.current = { id: "u_admin", role: "ADMIN", customPermissions: [] };
        h.db.reservation.findUnique.mockResolvedValue({ ...reservation, transaction: { paymentMethod: "ON_SITE", totalAmount: 60, _count: { refunds: 0 } } });
        expect((await changeReservationServicesAction("res1", ["cut", "beard"])).error).toMatch(/rozliczona w kasie/);
    });
});
