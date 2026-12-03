import { describe, it, expect, vi, beforeEach } from "vitest";
import {
    getBarberDayAvailabilityAction,
    rescheduleAppointmentAction,
} from "@/app/admin/calendar/reschedule-actions";
import { prisma } from "@/lib/prisma";
import { parseWarsawTimeToUTC } from "@/lib/calendar";
import * as permissions from "@/lib/auth/permissions";
import * as blockedSlotsModule from "@/lib/calendar/blocked-slots";
import * as schedulesModule from "@/lib/staff/schedules";
import type { BarberDailyScheduleResult } from "@/lib/staff/schedules";

const daySchedule = (patch: Partial<BarberDailyScheduleResult>): BarberDailyScheduleResult => ({
    barberId: "b1",
    dateStr: "2026-10-28",
    isDayOff: false,
    dayOffReason: null,
    workHours: { startMinute: 540, endMinute: 1020 },
    breaks: [{ startMinute: 720, endMinute: 750, name: "Przerwa obiadowa" }],
    partialDayOffRanges: [],
    substitution: null,
    ...patch,
});
import * as auditLoggerModule from "@/lib/admin/audit-logger";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        barber: {
            findUnique: vi.fn(),
            findMany: vi.fn(),
        },
        chair: {
            findMany: vi.fn(),
            findUnique: vi.fn(),
        },
        reservation: {
            findMany: vi.fn(),
            findUnique: vi.fn(),
            findFirst: vi.fn(),
            update: vi.fn(),
        },
        barberDayOff: {
            findFirst: vi.fn(),
        },
        notification: {
            create: vi.fn(),
        },
        auditLog: {
            create: vi.fn(),
        },
        reservationChangeOffer: {
            updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        $transaction: vi.fn(),
    },
}));

vi.mock("@/lib/notifications/events", () => ({ notifyEvent: vi.fn().mockResolvedValue({ inApp: 1, email: "SENT" }) }));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

describe("Przełożenie wizyty: siatka godzin i kolizje", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(permissions, "assertPermission").mockResolvedValue({
            id: "admin-1",
            email: "admin@freshcut.pl",
            firstName: "Admin",
            lastName: "Barbershop",
            fullName: "Admin Barbershop",
            role: "ADMIN",
            isBlocked: false,
            isArchived: false,
            customPermissions: [],
        });

        vi.mocked(prisma.$transaction).mockImplementation(async (callback: unknown) => {
            const mockTx = {
                $executeRaw: vi.fn().mockResolvedValue(1),
                reservation: prisma.reservation,
                barber: prisma.barber,
                chair: prisma.chair,
                barberDayOff: prisma.barberDayOff,
                notification: prisma.notification,
                auditLog: prisma.auditLog,
                reservationChangeOffer: (prisma as unknown as { reservationChangeOffer: unknown }).reservationChangeOffer,
            };
            return (callback as (tx: unknown) => Promise<unknown>)(mockTx);
        });
    });

    describe("1. getBarberDayAvailabilityAction (Siatka dostępności i fitting usług)", () => {
        it("zwraca błąd, gdy fryzjer nie istnieje lub jest nieaktywny", async () => {
            vi.mocked(prisma.barber.findUnique).mockResolvedValue(null);

            const result = await getBarberDayAvailabilityAction({
                barberId: "non-existent",
                dateStr: "2026-10-28",
            });

            expect(result.error).toContain("nie istnieje lub jest nieaktywny");
            expect(result.slots).toHaveLength(0);
        });

        it("oblicza prawidłowo sloty dostępne oraz oznacza przerwę obiadową i kolizje", async () => {
            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "b1",
                name: "Piotr Nowak",
                role: "Master Barber",
                isActive: true,
                breakStartMinute: 720,
                breakEndMinute: 750,
                defaultChairId: "ch1",
                defaultChair: { id: "ch1", number: 1, name: "Fotel 1" },
                schedules: [
                    { id: "s1", barberId: "b1", dayOfWeek: 3, startMinute: 540, endMinute: 1020, isWorking: true },
                ],
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);

            vi.mocked(prisma.chair.findMany).mockResolvedValue([
                { id: "ch1", number: 1, name: "Fotel 1", isActive: true },
            ] as unknown as Awaited<ReturnType<typeof prisma.chair.findMany>>);

            vi.mocked(prisma.barberDayOff.findFirst).mockResolvedValue(null);
            vi.spyOn(schedulesModule, "getBarberDailySchedule").mockResolvedValue(daySchedule({}));

            vi.spyOn(blockedSlotsModule, "getBlockedRangesForTarget").mockResolvedValue({
                isHoliday: false,
                holidayName: null,
                blockedRanges: [],
            });

            const resStart = parseWarsawTimeToUTC("2026-10-28", "10:00");
            const resEnd = parseWarsawTimeToUTC("2026-10-28", "10:45");

            vi.mocked(prisma.reservation.findMany).mockResolvedValue([
                {
                    id: "existing-res-1",
                    startTime: resStart,
                    endTime: resEnd,
                    barberId: "b1",
                    user: { fullName: "Marek Testowy", phoneBody: "500100200" },
                    services: [{ service: { name: "Strzyżenie Brody" } }],
                },
            ] as unknown as Awaited<ReturnType<typeof prisma.reservation.findMany>>);

            const result = await getBarberDayAvailabilityAction({
                barberId: "b1",
                dateStr: "2026-10-28",
                durationMinutes: 30,
            });

            expect(result.error).toBeUndefined();
            expect(result.barberName).toBe("Piotr Nowak");
            expect(result.workingHours?.startFormatted).toBe("09:00");
            expect(result.workingHours?.endFormatted).toBe("17:00");
            expect(result.lunchBreak?.formatted).toBe("12:00 - 12:30");

            const slot830 = result.slots.find((s) => s.time === "08:30");
            expect(slot830?.status).toBe("OUT_OF_HOURS");
            expect(slot830?.canFit).toBe(false);

            const slot900 = result.slots.find((s) => s.time === "09:00");
            expect(slot900?.status).toBe("AVAILABLE");
            expect(slot900?.canFit).toBe(true);

            const slot945 = result.slots.find((s) => s.time === "09:45");
            expect(slot945?.status).toBe("AVAILABLE");
            expect(slot945?.canFit).toBe(false);
            expect(slot945?.conflictReason).toContain("Marek Testowy");

            const slot1000 = result.slots.find((s) => s.time === "10:00");
            expect(slot1000?.status).toBe("OCCUPIED");
            expect(slot1000?.canFit).toBe(false);
            expect(slot1000?.occupiedDetails?.clientName).toBe("Marek Testowy");

            const slot1200 = result.slots.find((s) => s.time === "12:00");
            expect(slot1200?.status).toBe("BREAK");
            expect(slot1200?.canFit).toBe(false);
        });

        it("oznacza cały dzień jako wolny, jeśli barber ma zaplanowany urlop", async () => {
            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "b1",
                name: "Piotr Nowak",
                isActive: true,
                schedules: [],
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);

            vi.mocked(prisma.chair.findMany).mockResolvedValue([]);
            vi.spyOn(schedulesModule, "getBarberDailySchedule").mockResolvedValue(
                daySchedule({ isDayOff: true, dayOffReason: "Wyjazd urlopowy", workHours: null, breaks: [] })
            );

            vi.spyOn(blockedSlotsModule, "getBlockedRangesForTarget").mockResolvedValue({
                isHoliday: false,
                holidayName: null,
                blockedRanges: [],
            });

            vi.mocked(prisma.reservation.findMany).mockResolvedValue([]);

            const result = await getBarberDayAvailabilityAction({
                barberId: "b1",
                dateStr: "2026-10-28",
            });

            expect(result.isDayOff).toBe(true);
            expect(result.dayOffReason).toBe("Wyjazd urlopowy");
            expect(result.slots.every((s) => s.status === "DAY_OFF" && s.canFit === false)).toBe(true);
        });

        it("uwzględnia nadpisanie godzin dnia i nieobecność częściową (dzień nie jest zamykany w całości)", async () => {
            vi.mocked(prisma.barber.findUnique).mockResolvedValue({ id: "b1", name: "Piotr Nowak", isActive: true } as never);
            vi.spyOn(schedulesModule, "getBarberDailySchedule").mockResolvedValue(
                daySchedule({
                    workHours: { startMinute: 600, endMinute: 900 },
                    breaks: [],
                    partialDayOffRanges: [{ startMinute: 720, endMinute: 780, reason: "Lekarz" }],
                })
            );
            vi.spyOn(blockedSlotsModule, "getBlockedRangesForTarget").mockResolvedValue({ isHoliday: false, holidayName: null, blockedRanges: [] });
            vi.mocked(prisma.reservation.findMany).mockResolvedValue([]);

            const result = await getBarberDayAvailabilityAction({ barberId: "b1", dateStr: "2026-10-28", durationMinutes: 30 });

            expect(result.isDayOff).toBe(false);
            expect(result.workingHours?.startFormatted).toBe("10:00");
            expect(result.slots.find((s) => s.time === "09:30")?.status).toBe("OUT_OF_HOURS");
            expect(result.slots.find((s) => s.time === "10:00")?.canFit).toBe(true);
            expect(result.slots.find((s) => s.time === "12:15")?.status).toBe("BLOCKED");
            expect(result.slots.find((s) => s.time === "13:00")?.canFit).toBe(true);
            expect(result.slots.find((s) => s.time === "14:45")?.canFit).toBe(false);
        });
    });

    describe("2. rescheduleAppointmentAction (Transakcyjna zmiana terminu i weryfikacja kolizji)", () => {
        it("odrzuca nieprawidłowe dane wejściowe", async () => {
            const res = await rescheduleAppointmentAction({
                reservationId: "",
                newBarberId: "b1",
                newDateStr: "invalid-date",
                newTimeStr: "25:99",
            });

            expect(res.error).toBeDefined();
        });

        it("odrzuca próbę przeniesienia nieistniejącej lub anulowanej wizyty", async () => {
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "r1",
                status: "CANCELLED",
                startTime: new Date(),
                endTime: new Date(),
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            const res = await rescheduleAppointmentAction({
                reservationId: "r1",
                newBarberId: "b1",
                newDateStr: "2026-10-28",
                newTimeStr: "11:00",
            });

            expect(res.error).toContain("Nie można przenieść wizyty o statusie: CANCELLED");
        });

        it("odrzuca przeniesienie, jeśli termin koliduje z inną rezerwacją fryzjera", async () => {
            const now = new Date();
            const futureStart = new Date(now.getTime() + 3600000);
            const futureEnd = new Date(now.getTime() + 7200000);

            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "r1",
                status: "CONFIRMED",
                startTime: futureStart,
                endTime: futureEnd,
                barberId: "b1",
                barber: { name: "Piotr Nowak" },
                services: [],
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "b2",
                name: "Jan Kowalski",
                isActive: true,
                breakStartMinute: 720,
                breakEndMinute: 750,
                schedules: [{ dayOfWeek: 3, startMinute: 480, endMinute: 1080, isWorking: true }],
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);

            vi.mocked(prisma.barberDayOff.findFirst).mockResolvedValue(null);

            vi.spyOn(blockedSlotsModule, "getBlockedRangesForTarget").mockResolvedValue({
                isHoliday: false,
                holidayName: null,
                blockedRanges: [],
            });

            vi.mocked(prisma.reservation.findFirst).mockResolvedValue({
                id: "colliding-1",
                user: { fullName: "Krzysztof Klient" },
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findFirst>>);

            const res = await rescheduleAppointmentAction({
                reservationId: "r1",
                newBarberId: "b2",
                newDateStr: "2026-10-28",
                newTimeStr: "10:00",
            });

            expect(res.error).toContain("Kolizja terminów!");
            expect(res.error).toContain("Krzysztof Klient");
        });

        it("odrzuca przeniesienie, jeśli termin koliduje z przerwą obiadową fryzjera", async () => {
            const now = new Date();
            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "r1",
                status: "CONFIRMED",
                startTime: now,
                endTime: new Date(now.getTime() + 30 * 60000),
                barberId: "b1",
                barber: { name: "Piotr Nowak" },
                services: [],
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "b1",
                name: "Piotr Nowak",
                isActive: true,
                breakStartMinute: 720,
                breakEndMinute: 750,
                schedules: [{ dayOfWeek: 3, startMinute: 480, endMinute: 1080, isWorking: true }],
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);

            vi.mocked(prisma.barberDayOff.findFirst).mockResolvedValue(null);
            vi.spyOn(schedulesModule, "getBarberDailySchedule").mockResolvedValue(daySchedule({ workHours: { startMinute: 480, endMinute: 1080 } }));
            vi.spyOn(blockedSlotsModule, "getBlockedRangesForTarget").mockResolvedValue({ isHoliday: false, holidayName: null, blockedRanges: [] });

            const res = await rescheduleAppointmentAction({
                reservationId: "r1",
                newBarberId: "b1",
                newDateStr: "2026-10-28",
                newTimeStr: "12:15",
            });

            expect(res.error).toContain("koliduje z przerwą barbera");
            expect(res.error).toContain("12:00–12:30");
        });

        it("pomyślnie przenosi wizytę, zapisuje AuditLog i wysyła powiadomienie", async () => {
            const recordAuditSpy = vi.spyOn(auditLoggerModule, "recordAuditLog").mockResolvedValue();

            const oldStart = new Date("2026-10-27T10:00:00.000Z");
            const oldEnd = new Date("2026-10-27T10:45:00.000Z");

            vi.mocked(prisma.reservation.findUnique).mockResolvedValue({
                id: "r1",
                userId: "user-100",
                status: "CONFIRMED",
                startTime: oldStart,
                endTime: oldEnd,
                barberId: "b1",
                barber: { name: "Piotr Nowak" },
                chairId: null,
                services: [],
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.findUnique>>);

            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "b1",
                name: "Piotr Nowak",
                isActive: true,
                breakStartMinute: 720,
                breakEndMinute: 750,
                defaultChairId: "ch1",
                schedules: [{ dayOfWeek: 3, startMinute: 480, endMinute: 1080, isWorking: true }],
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);

            vi.mocked(prisma.barberDayOff.findFirst).mockResolvedValue(null);
            vi.mocked(prisma.reservation.findFirst).mockResolvedValue(null);
            vi.spyOn(schedulesModule, "getBarberDailySchedule").mockResolvedValue(daySchedule({ workHours: { startMinute: 480, endMinute: 1080 } }));

            vi.spyOn(blockedSlotsModule, "getBlockedRangesForTarget").mockResolvedValue({
                isHoliday: false,
                holidayName: null,
                blockedRanges: [],
            });

            vi.mocked(prisma.reservation.update).mockResolvedValue({
                id: "r1",
                startTime: new Date("2026-10-28T09:00:00.000Z"),
                endTime: new Date("2026-10-28T09:45:00.000Z"),
                barber: { name: "Piotr Nowak" },
            } as unknown as Awaited<ReturnType<typeof prisma.reservation.update>>);

            const res = await rescheduleAppointmentAction({
                reservationId: "r1",
                newBarberId: "b1",
                newDateStr: "2026-10-28",
                newTimeStr: "11:00",
                reason: "Prośba telefoniczna klienta",
            });

            expect(res.error).toBeUndefined();
            if ("data" in res) {
                expect(res.success).toBe(true);
            expect((prisma as unknown as { reservationChangeOffer: { updateMany: ReturnType<typeof vi.fn> } }).reservationChangeOffer.updateMany).toHaveBeenCalledWith({
                where: { reservationId: "r1", status: "OPEN" },
                data: { status: "SUPERSEDED", resolvedAt: expect.any(Date) },
            });
                expect(res.data?.barberName).toBe("Piotr Nowak");
            }

            expect(prisma.reservation.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: "r1" },
                    data: expect.objectContaining({
                        barberId: "b1",
                        chairId: null,
                    }),
                })
            );

            expect(recordAuditSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "APPOINTMENT_RESCHEDULED",
                    entity: "Reservation",
                    entityId: "r1",
                    reason: "Prośba telefoniczna klienta",
                })
            );

            const { notifyEvent } = await import("@/lib/notifications/events");
            expect(notifyEvent).toHaveBeenCalledWith(
                "RESCHEDULED_BY_SALON",
                expect.objectContaining({ reservationId: "r1", reason: "Prośba telefoniczna klienta", previousStartTime: expect.any(Date) })
            );
        });
    });
});
