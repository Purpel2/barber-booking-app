import { describe, it, expect, vi, beforeEach } from "vitest";
import { getBarberDailySchedule } from "@/lib/staff/schedules";
import { enumerateDayKeys, findExceptionCollisions } from "@/lib/staff/schedule-exceptions";

import { prisma } from "@/lib/prisma";
import * as permissions from "@/lib/auth/permissions";
import * as auditLoggerModule from "@/lib/admin/audit-logger";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        barber: {
            findUnique: vi.fn(),
            findMany: vi.fn(),
        },
        barberSchedule: {
            findUnique: vi.fn(),
        },
        barberBreak: {
            deleteMany: vi.fn(),
            createMany: vi.fn(),
            findMany: vi.fn(),
        },
        barberDayOff: {
            findMany: vi.fn(),
            create: vi.fn(),
            delete: vi.fn(),
        },
        barberDayOverride: {
            findUnique: vi.fn(),
            findMany: vi.fn().mockResolvedValue([]),
        },
        barberSubstitution: {
            findFirst: vi.fn(),
            findUnique: vi.fn(),
            findMany: vi.fn(),
            create: vi.fn(),
            delete: vi.fn(),
        },
        reservation: {
            findMany: vi.fn().mockResolvedValue([]),
        },
        $transaction: vi.fn((callback) => callback(prisma)),
    },
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

describe("Grafiki pracy: przerwy i wyjątki", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(permissions, "assertPermission").mockResolvedValue({ id: "admin-1", role: "ADMIN" } as never);
        vi.spyOn(auditLoggerModule, "recordAuditLog").mockResolvedValue(undefined as never);
    });

    describe("2. Pobieranie harmonogramu pracownika (getBarberDailySchedule)", () => {
        const barberId = "barber-1";
        const dateStr = "2026-11-10";

        it("zwraca isDayOff: true gdy pracownik jest nieaktywny", async () => {
            vi.mocked(prisma.barber.findUnique).mockResolvedValueOnce({
                id: barberId,
                name: "Jan Kowalski",
                isActive: false,
                breakStartMinute: null,
                breakEndMinute: null,
            } as never);
            vi.mocked(prisma.barberDayOff.findMany).mockResolvedValueOnce([]);
            vi.mocked(prisma.barberSubstitution.findFirst).mockResolvedValueOnce(null);
            vi.mocked(prisma.barberDayOverride.findUnique).mockResolvedValueOnce(null);
            vi.mocked(prisma.barberSchedule.findUnique).mockResolvedValueOnce(null);

            const result = await getBarberDailySchedule(barberId, dateStr);

            expect(result.isDayOff).toBe(true);
            expect(result.dayOffReason).toContain("nieaktywny");
            expect(result.workHours).toBeNull();
        });

        it("poprawnie rozpoznaje całodniowy urlop (isAllDay: true)", async () => {
            vi.mocked(prisma.barber.findUnique).mockResolvedValueOnce({
                id: barberId,
                name: "Jan Kowalski",
                isActive: true,
                breakStartMinute: 720,
                breakEndMinute: 750,
            } as never);
            vi.mocked(prisma.barberDayOff.findMany).mockResolvedValueOnce([
                {
                    id: "off-1",
                    barberId,
                    isAllDay: true,
                    reason: "Urlop wypoczynkowy",
                    startDate: new Date("2026-11-10T00:00:00Z"),
                    endDate: new Date("2026-11-10T23:59:59Z"),
                    startMinute: null,
                    endMinute: null,
                    createdAt: new Date(),
                },
            ] as never);
            vi.mocked(prisma.barberSubstitution.findFirst).mockResolvedValueOnce(null);
            vi.mocked(prisma.barberDayOverride.findUnique).mockResolvedValueOnce(null);
            vi.mocked(prisma.barberSchedule.findUnique).mockResolvedValueOnce(null);

            const result = await getBarberDailySchedule(barberId, dateStr);

            expect(result.isDayOff).toBe(true);
            expect(result.dayOffReason).toBe("Urlop wypoczynkowy");
            expect(result.workHours).toBeNull();
        });

        it("zwraca godziny pracy oraz partialDayOffRanges dla urlopu częściowego (isAllDay: false)", async () => {
            vi.mocked(prisma.barber.findUnique).mockResolvedValueOnce({
                id: barberId,
                name: "Jan Kowalski",
                isActive: true,
                breakStartMinute: null,
                breakEndMinute: null,
            } as never);
            vi.mocked(prisma.barberDayOff.findMany).mockResolvedValueOnce([
                {
                    id: "off-2",
                    barberId,
                    isAllDay: false,
                    reason: "Wizyta u lekarza",
                    startDate: new Date("2026-11-10T00:00:00Z"),
                    endDate: new Date("2026-11-10T23:59:59Z"),
                    startMinute: 600,
                    endMinute: 720,
                    createdAt: new Date(),
                },
            ] as never);
            vi.mocked(prisma.barberSubstitution.findFirst).mockResolvedValueOnce(null);
            vi.mocked(prisma.barberDayOverride.findUnique).mockResolvedValueOnce(null);
            vi.mocked(prisma.barberSchedule.findUnique).mockResolvedValueOnce({
                id: "sched-1",
                barberId,
                dayOfWeek: 2,
                isWorking: true,
                startMinute: 480,
                endMinute: 1080,
                breaks: [
                    { id: "brk-1", scheduleId: "sched-1", startMinute: 800, endMinute: 830, name: "Przerwa" },
                ],
            } as never);

            const result = await getBarberDailySchedule(barberId, dateStr);

            expect(result.isDayOff).toBe(false);
            expect(result.workHours).toEqual({ startMinute: 480, endMinute: 1080 });
            expect(result.partialDayOffRanges).toHaveLength(1);
            expect(result.partialDayOffRanges[0]).toEqual({
                startMinute: 600,
                endMinute: 720,
                reason: "Wizyta u lekarza",
            });
            expect(result.breaks).toHaveLength(1);
            expect(result.breaks[0].startMinute).toBe(800);
        });

        it("zwraca aktywne zastępstwo pracownicze (BarberSubstitution)", async () => {
            vi.mocked(prisma.barber.findUnique).mockResolvedValueOnce({
                id: barberId,
                name: "Jan Kowalski",
                isActive: true,
                breakStartMinute: null,
                breakEndMinute: null,
            } as never);
            vi.mocked(prisma.barberDayOff.findMany).mockResolvedValueOnce([]);
            vi.mocked(prisma.barberSubstitution.findFirst).mockResolvedValueOnce({
                id: "sub-1",
                absentBarberId: barberId,
                substituteBarberId: "barber-2",
                startDate: new Date("2026-11-10T00:00:00Z"),
                endDate: new Date("2026-11-12T23:59:59Z"),
                notes: "Zastępstwo na czas targów fryzjerskich",
                substituteBarber: { id: "barber-2", name: "Piotr Nowak" },
            } as never);
            vi.mocked(prisma.barberDayOverride.findUnique).mockResolvedValueOnce(null);
            vi.mocked(prisma.barberSchedule.findUnique).mockResolvedValueOnce({
                id: "sched-1",
                barberId,
                dayOfWeek: 2,
                isWorking: true,
                startMinute: 540,
                endMinute: 1020,
                breaks: [],
            } as never);

            const result = await getBarberDailySchedule(barberId, dateStr);

            expect(result.substitution).not.toBeNull();
            expect(result.substitution?.isSubstituted).toBe(true);
            expect(result.substitution?.substituteBarberId).toBe("barber-2");
            expect(result.substitution?.substituteBarberName).toBe("Piotr Nowak");
            expect(result.substitution?.notes).toBe("Zastępstwo na czas targów fryzjerskich");
        });
    });

    describe("4. Wyjątek w grafiku — logika kolizji (findExceptionCollisions)", () => {
        const visits = [
            { id: "a", dayKey: "2026-11-24", startMinute: 540, endMinute: 600 },
            { id: "b", dayKey: "2026-11-24", startMinute: 720, endMinute: 780 },
            { id: "c", dayKey: "2026-11-25", startMinute: 1020, endMinute: 1080 },
            { id: "d", dayKey: "2026-11-27", startMinute: 600, endMinute: 660 },
        ];

        it("nieobecność: wszystkie wizyty w zakresie dni", () => {
            const hit = findExceptionCollisions({ type: "ABSENCE", startDate: "2026-11-24", endDate: "2026-11-25" }, visits);
            expect(hit.map((v) => v.id)).toEqual(["a", "b", "c"]);
        });

        it("inne godziny: wizyty wychodzące poza nowe okno pracy", () => {
            const hit = findExceptionCollisions(
                { type: "HOURS", startDate: "2026-11-24", endDate: "2026-11-25", startMinute: 600, endMinute: 1020 },
                visits
            );
            expect(hit.map((v) => v.id)).toEqual(["a", "c"]);
        });

        it("przerwa: tylko wizyty nachodzące na okno przerwy", () => {
            const hit = findExceptionCollisions(
                { type: "BREAK", startDate: "2026-11-24", endDate: "2026-11-24", startMinute: 750, endMinute: 810 },
                visits
            );
            expect(hit.map((v) => v.id)).toEqual(["b"]);
        });

        it("enumerateDayKeys obejmuje zmianę czasu i granice miesiąca", () => {
            expect(enumerateDayKeys("2026-10-24", "2026-10-26")).toEqual(["2026-10-24", "2026-10-25", "2026-10-26"]);
            expect(enumerateDayKeys("2026-11-30", "2026-12-01")).toEqual(["2026-11-30", "2026-12-01"]);
        });
    });
});
