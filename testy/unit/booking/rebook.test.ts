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

import { buildRebookWeeks, nearestTimes, rebookWeekDays } from "@/lib/booking/rebook-week";
import type { DayAvailability } from "@/lib/booking/availability";

beforeEach(() => vi.clearAllMocks());

const day = (slots: string[], taken: string[] = [], isWorking = true, reason: string | null = null): DayAvailability => ({
    success: true,
    isWorking,
    reason,
    slots,
    unavailableSlots: taken,
    pastSlots: [],
    allPassedForToday: false,
    slotsUnavailableByDuration: [],
    slotsUnavailableByReservation: taken,
});

describe("Kolejna wizyta przy kasie: tydzień → dzień → godzina", () => {
    it("tydzień od poniedziałku, ten sam dzień tygodnia domyślnie, najbliższa godzina", () => {
        expect(rebookWeekDays("2026-11-26", 4)[0]).toBe("2026-12-21");
        const weeks = buildRebookWeeks({
            baseDay: "2026-11-26",
            preferredMinute: 840,
            weeks: [4],
            dayAvailability: (d) => (d === "2026-12-24" ? day(["13:00", "14:00", "15:00"], ["14:00"]) : d === "2026-12-22" ? day(["10:00"]) : day([], [], false, "Wolne")),
        });
        expect(weeks[0].defaultDate).toBe("2026-12-24");
        expect(weeks[0].days.find((x) => x.date === "2026-12-24")?.suggestedTime).toBe("13:00");
        expect(weeks[0].days.find((x) => x.date === "2026-12-25")?.unavailableReason).toBe("Wolne");
    });
    it("gdy dzień tygodnia pełny — najbliższy dzień z terminami", () => {
        const weeks = buildRebookWeeks({ baseDay: "2026-11-26", preferredMinute: 600, weeks: [3], dayAvailability: (d) => (d === "2026-12-16" ? day(["09:00"]) : day(["09:00"], ["09:00"])) });
        expect(weeks[0].defaultDate).toBe("2026-12-16");
    });
    it("godziny najbliższe ostatniej, chronologicznie", () => {
        expect(nearestTimes(["08:00", "09:00", "13:45", "14:15", "18:00"], 840, 3)).toEqual(["13:45", "14:15", "18:00"]);
        expect(nearestTimes(["08:00", "09:00", "13:45"], 600, 2)).toEqual(["09:00", "08:00"].sort());
    });
});
