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

import { resolveDailySchedule } from "@/lib/staff/schedules";
import { resolveBlockedRanges } from "@/lib/calendar/blocked-slots";
import { getRangeAvailability, freeSlots } from "@/lib/booking/range-availability";

beforeEach(() => vi.clearAllMocks());

describe("Grafik i blokady — czyste reguły wspólne dla dnia i zakresu", () => {
    const barber = { id: "b1", name: "Kuba", isActive: true, breakStartMinute: null, breakEndMinute: null };
    it("nadpisanie dnia ma pierwszeństwo przed grafikiem tygodniowym", () => {
        const r = resolveDailySchedule({
            barberId: "b1",
            dateStr: "2026-12-01",
            barber,
            dayOffs: [],
            substitution: null,
            dayOverride: { isWorking: true, startMinute: 600, endMinute: 1080 },
            weeklySchedule: { isWorking: true, startMinute: 480, endMinute: 960, breaks: [] },
            openingHours: OPEN,
        });
        expect(r.workHours).toEqual({ startMinute: 600, endMinute: 1080 });
    });
    it("święto blokuje cały dzień", () => {
        const r = resolveBlockedRanges({ holidays: [{ date: "12-25", name: "Boże Narodzenie" }], blocks: [], dateStr: "2026-12-25", dayOfWeek: 5 });
        expect(r.isHoliday).toBe(true);
    });

    it("getRangeAvailability: 1 komplet zapytań na wiele dni; nadpisanie godzin i rezerwacje", async () => {
        h.db.barber.findMany.mockResolvedValue([barber]);
        h.db.barberDayOff.findMany.mockResolvedValue([]);
        h.db.barberSubstitution.findMany.mockResolvedValue([]);
        h.db.barberDayOverride.findMany.mockResolvedValue([{ barberId: "b1", date: "2026-12-02", isWorking: true, startMinute: 600, endMinute: 720 }]);
        h.db.barberSchedule.findMany.mockResolvedValue([
            { barberId: "b1", dayOfWeek: 2, isWorking: true, startMinute: 540, endMinute: 660, breaks: [] },
            { barberId: "b1", dayOfWeek: 3, isWorking: true, startMinute: 480, endMinute: 960, breaks: [] },
        ]);
        h.db.salonHoliday.findMany.mockResolvedValue([]);
        h.db.timeSlotBlock.findMany.mockResolvedValue([]);
        h.db.reservation.findMany.mockResolvedValue([{ barberId: "b1", startTime: new Date("2026-12-01T09:00:00Z"), endTime: new Date("2026-12-01T09:30:00Z") }]);
        const out = await getRangeAvailability({ barberIds: ["b1"], dateKeys: ["2026-12-01", "2026-12-02"], durationFor: () => 30, now: new Date("2026-11-26T12:00:00Z") });
        expect(freeSlots(out.get("b1")!.get("2026-12-01"))).toEqual(["09:00", "09:15", "09:30", "10:30"]);
        expect(out.get("b1")!.get("2026-12-02")!.slots[0]).toBe("10:00");
        expect(h.db.reservation.findMany).toHaveBeenCalledTimes(1);
    });
});
