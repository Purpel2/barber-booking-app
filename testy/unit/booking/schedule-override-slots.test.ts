/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        user: { findUnique: vi.fn(), findMany: vi.fn() },
        notification: { create: vi.fn() },
        contactInquiry: { findMany: vi.fn() },
        reservation: { findMany: vi.fn() },
    };
    return { db, sendEmail: vi.fn(), schedule: vi.fn(), blocked: vi.fn(), actor: { id: "u_admin", role: "ADMIN", customPermissions: [] as string[] } };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/notifications/email-dispatcher", () => ({ sendEmail: h.sendEmail }));
vi.mock("@/lib/marketing/campaign-queue", () => ({ cancelScheduledCampaign: vi.fn(), enqueueCampaign: vi.fn(), processCampaignQueue: vi.fn() }));
vi.mock("@/lib/marketing/audiences", () => ({ canReceive: vi.fn(), loadAudience: vi.fn() }));
vi.mock("@/lib/settings/public-settings", () => ({ getPublicSalonProfile: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn(async () => h.actor) }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/staff/schedules", async (orig) => ({ ...(await orig<any>()), getBarberDailySchedule: h.schedule }));
vi.mock("@/lib/calendar/blocked-slots", async (orig) => ({ ...(await orig<any>()), getBlockedRangesForTarget: h.blocked }));

import { getBarberDayAvailability } from "@/lib/booking/availability";
import { resolveDailySchedule } from "@/lib/staff/schedules";

beforeEach(() => {
    vi.clearAllMocks();
});

describe("Wyjątek godzin pracy zmienia sloty rezerwacji online", () => {
    it("nadpisanie 12:00–14:00 daje sloty wyłącznie w tym oknie", async () => {
        const OPEN = Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i + 1, isOpen: true, openMinute: 420, closeMinute: 1260 }));
        const schedule = resolveDailySchedule({
            barberId: "b1",
            dateStr: "2026-12-10",
            barber: { id: "b1", name: "Kuba", isActive: true, breakStartMinute: null, breakEndMinute: null },
            dayOffs: [],
            substitution: null,
            dayOverride: { isWorking: true, startMinute: 720, endMinute: 840 },
            weeklySchedule: { isWorking: true, startMinute: 540, endMinute: 1080, breaks: [] },
            openingHours: OPEN as any,
        });
        h.schedule.mockResolvedValue(schedule);
        h.blocked.mockResolvedValue({ isHoliday: false, holidayName: null, blockedRanges: [] });
        h.db.reservation.findMany.mockResolvedValue([]);
        const day = await getBarberDayAvailability("b1", "2026-12-10", 30, new Date("2026-12-01T09:00:00Z"));
        expect(day.isWorking).toBe(true);
        expect(day.slots[0]).toBe("12:00");
        expect(day.slots.every((t) => t >= "12:00" && t < "14:00")).toBe(true);
        expect(day.slots).not.toContain("09:00");
    });

    it("dodatkowy dzień pracy w dniu zamkniętym salonu daje godziny wyjątku, a grafik stały w taki dzień nie", () => {
        const CLOSED_SAT = Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i + 1, isOpen: i + 1 < 6, openMinute: 480, closeMinute: 960 }));
        const base = {
            barberId: "b1",
            dateStr: "2026-12-05",
            barber: { id: "b1", name: "Adam", isActive: true, breakStartMinute: null, breakEndMinute: null },
            dayOffs: [],
            substitution: null,
            openingHours: CLOSED_SAT as any,
        };
        const extra = resolveDailySchedule({ ...base, dayOverride: { isWorking: true, startMinute: 480, endMinute: 780 }, weeklySchedule: null });
        expect(extra.workHours).toEqual({ startMinute: 480, endMinute: 780 });
        const weeklyOnly = resolveDailySchedule({ ...base, dayOverride: null, weeklySchedule: { isWorking: true, startMinute: 480, endMinute: 780, breaks: [] } });
        expect(weeklyOnly.workHours).toBeNull();
        expect(weeklyOnly.dayOffReason).toBe("Salon zamknięty");
    });
});
