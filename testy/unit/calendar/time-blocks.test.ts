import { describe, it, expect, vi, beforeEach } from "vitest";
import { getBlockedRangesForTarget } from "@/lib/calendar/blocked-slots";
import { detectBlockCollisions } from "@/lib/calendar/collision-detector";
import { createTimeSlotBlockAction } from "@/app/admin/calendar/block-actions";
import { prisma } from "@/lib/prisma";
import * as permissions from "@/lib/auth/permissions";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        salonHoliday: {
            findMany: vi.fn(),
        },
        timeSlotBlock: {
            findMany: vi.fn(),
            create: vi.fn(),
            delete: vi.fn(),
            findUnique: vi.fn(),
        },
        barber: {
            findUnique: vi.fn(),
            findMany: vi.fn(),
        },
        chair: {
            findMany: vi.fn(),
        },
        reservation: {
            findMany: vi.fn(),
        },
        auditLog: {
            create: vi.fn(),
        },
    },
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

describe("Blokady czasu: zakresy i kolizje z wizytami", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(permissions, "assertPermission").mockResolvedValue({
            id: "admin-user-1",
            email: "admin@freshcut.pl",
            firstName: "Admin",
            lastName: "Barbershop",
            fullName: "Admin Barbershop",
            role: "ADMIN",
            isBlocked: false,
            isArchived: false,
            customPermissions: [],
        });
    });

    describe("1. getBlockedRangesForTarget (Sprawdzanie blokad i zakresów)", () => {
        it("powinien zwrócić dzień wolny (święto) z tabeli SalonHoliday", async () => {
            vi.mocked(prisma.salonHoliday.findMany).mockResolvedValue([
                { id: "h1", date: "05-01", name: "Święto Pracy", isClosed: true } as unknown as Awaited<ReturnType<typeof prisma.salonHoliday.findMany>>[0],
            ]);

            const res = await getBlockedRangesForTarget({
                dateStr: "2026-05-01",
                dayOfWeek: 5,
            });

            expect(res.isHoliday).toBe(true);
            expect(res.holidayName).toBe("Święto Pracy");
            expect(res.blockedRanges[0].startMinute).toBe(0);
            expect(res.blockedRanges[0].endMinute).toBe(1440);
        });

        it("blokada SALON powinna blokować każdego barbera w danym czasie", async () => {
            vi.mocked(prisma.salonHoliday.findMany).mockResolvedValue([]);
            vi.mocked(prisma.timeSlotBlock.findMany).mockResolvedValue([
                {
                    id: "b-salon",
                    title: "Dezynfekcja salonu",
                    scope: "SALON",
                    startDate: "2026-10-28",
                    endDate: "2026-10-28",
                    startMinute: 600,
                    endMinute: 660,
                    isAllDay: false,
                    isRecurring: false,
                    daysOfWeek: [],
                    barberIds: [],
                    chairNumbers: [],
                    isActive: true,
                    reason: "Dezynfekcja",
                } as unknown as Awaited<ReturnType<typeof prisma.timeSlotBlock.findMany>>[0],
            ]);

            const res1 = await getBlockedRangesForTarget({
                dateStr: "2026-10-28",
                dayOfWeek: 3,
                barberId: "barber-1",
            });
            expect(res1.blockedRanges).toHaveLength(1);
            expect(res1.blockedRanges[0].startMinute).toBe(600);

            const res2 = await getBlockedRangesForTarget({
                dateStr: "2026-10-28",
                dayOfWeek: 3,
                barberId: "barber-2",
            });
            expect(res2.blockedRanges).toHaveLength(1);
        });

        it("blokada BARBER powinna blokować tylko wybranego barbera", async () => {
            vi.mocked(prisma.salonHoliday.findMany).mockResolvedValue([]);
            vi.mocked(prisma.timeSlotBlock.findMany).mockResolvedValue([
                {
                    id: "b-barber",
                    title: "Szkolenie techniczne Kamila",
                    scope: "BARBER",
                    barberIds: ["barber-kamil"],
                    chairNumbers: [],
                    startDate: "2026-10-29",
                    endDate: "2026-10-29",
                    startMinute: 720,
                    endMinute: 840,
                    isAllDay: false,
                    isRecurring: false,
                    daysOfWeek: [],
                    isActive: true,
                    reason: "Szkolenie",
                } as unknown as Awaited<ReturnType<typeof prisma.timeSlotBlock.findMany>>[0],
            ]);

            const resKamil = await getBlockedRangesForTarget({
                dateStr: "2026-10-29",
                dayOfWeek: 4,
                barberId: "barber-kamil",
            });
            expect(resKamil.blockedRanges).toHaveLength(1);
            expect(resKamil.blockedRanges[0].reason).toBe("Szkolenie");

            const resAdam = await getBlockedRangesForTarget({
                dateStr: "2026-10-29",
                dayOfWeek: 4,
                barberId: "barber-adam",
            });
            expect(resAdam.blockedRanges).toHaveLength(0);
        });

        it("blokada CHAIR powinna blokować barbera przypisanego do danego fotela", async () => {
            vi.mocked(prisma.salonHoliday.findMany).mockResolvedValue([]);
            vi.mocked(prisma.barber.findUnique).mockResolvedValue({
                id: "barber-with-chair-1",
                defaultChair: { number: 1 },
            } as unknown as Awaited<ReturnType<typeof prisma.barber.findUnique>>);

            vi.mocked(prisma.timeSlotBlock.findMany).mockResolvedValue([
                {
                    id: "b-chair",
                    title: "Konserwacja fotela 1",
                    scope: "CHAIR",
                    chairNumbers: [1],
                    barberIds: [],
                    startDate: "2026-10-30",
                    endDate: "2026-10-30",
                    startMinute: 600,
                    endMinute: 720,
                    isAllDay: false,
                    isRecurring: false,
                    daysOfWeek: [],
                    isActive: true,
                    reason: "Wymiana siłownika hydraulicznego",
                } as unknown as Awaited<ReturnType<typeof prisma.timeSlotBlock.findMany>>[0],
            ]);

            const res = await getBlockedRangesForTarget({
                dateStr: "2026-10-30",
                dayOfWeek: 5,
                barberId: "barber-with-chair-1",
            });

            expect(res.blockedRanges).toHaveLength(1);
            expect(res.blockedRanges[0].reason).toBe("Wymiana siłownika hydraulicznego");
        });
    });

    describe("2. detectBlockCollisions (Wykrywanie kolizji z wizytami)", () => {
        it("powinien wykryć kolizję gdy w godzinach blokady istnieje potwierdzona rezerwacja", async () => {
            vi.mocked(prisma.reservation.findMany).mockResolvedValue([
                {
                    id: "res-col-1",
                    totalPrice: 120,
                    startTime: new Date("2026-10-28T10:00:00Z"),
                    endTime: new Date("2026-10-28T11:00:00Z"),
                    status: "CONFIRMED",
                    user: {
                        fullName: "Piotr Klient",
                        phonePrefix: "+48",
                        phoneBody: "501111222",
                        email: "piotr@example.com",
                    },
                    barber: { id: "barber-1", name: "Kamil Fryzjer" },
                    chair: { name: "Fotel 1", number: 1 },
                    services: [{ service: { name: "Combo Fresh Cut" } }],
                } as unknown as Awaited<ReturnType<typeof prisma.reservation.findMany>>[0],
            ]);

            const result = await detectBlockCollisions({
                scope: "SALON",
                startDate: "2026-10-28",
                endDate: "2026-10-28",
                startMinute: 600,
                endMinute: 720,
            });

            expect(result.hasCollisions).toBe(true);
            expect(result.collisionsCount).toBe(1);
            expect(result.collidingReservations[0].clientName).toBe("Piotr Klient");
            expect(result.collidingReservations[0].serviceNames).toBe("Combo Fresh Cut");
        });

        it("powinien zwrócić hasCollisions = false gdy brak kolidujących wizyt", async () => {
            vi.mocked(prisma.reservation.findMany).mockResolvedValue([]);

            const result = await detectBlockCollisions({
                scope: "SALON",
                startDate: "2026-11-01",
                endDate: "2026-11-01",
                startMinute: 600,
                endMinute: 720,
            });

            expect(result.hasCollisions).toBe(false);
            expect(result.collisionsCount).toBe(0);
        });
    });

    describe("3. createTimeSlotBlockAction (Serwerowe tworzenie blokady)", () => {
        it("powinien zablokować zapis i zwrócić collisionError jeśli wykryto kolizje bez flagi force", async () => {
            vi.mocked(prisma.reservation.findMany).mockResolvedValue([
                {
                    id: "res-collision",
                    totalPrice: 100,
                    startTime: new Date("2026-10-28T10:00:00Z"),
                    endTime: new Date("2026-10-28T11:00:00Z"),
                    user: { fullName: "Marek Testowy" },
                    barber: { id: "b1", name: "Barber" },
                    services: [{ service: { name: "Strzyżenie" } }],
                } as unknown as Awaited<ReturnType<typeof prisma.reservation.findMany>>[0],
            ]);

            const res = await createTimeSlotBlockAction({
                title: "Serwis klimatyzacji",
                scope: "SALON",
                startDate: "2026-10-28",
                startMinute: 600,
                endMinute: 700,
            });

            expect(res.collisionError).toBe(true);
            expect(res.collisionsCount).toBe(1);
            expect(prisma.timeSlotBlock.create).not.toHaveBeenCalled();
        });

        it("powinien zapisać blokadę i utworzyć wpis w AuditLog przy braku kolizji", async () => {
            vi.mocked(prisma.reservation.findMany).mockResolvedValue([]);
            vi.mocked(prisma.timeSlotBlock.create).mockResolvedValue({
                id: "block-created-1",
                title: "Malowanie salonu",
                scope: "SALON",
                startDate: "2026-11-02",
                endDate: "2026-11-02",
                barberIds: [],
                chairNumbers: [],
            } as unknown as Awaited<ReturnType<typeof prisma.timeSlotBlock.create>>);

            const res = await createTimeSlotBlockAction({
                title: "Malowanie salonu",
                scope: "SALON",
                startDate: "2026-11-02",
                startMinute: 480,
                endMinute: 960,
            });

            expect(res.success).toBe(true);
            expect(prisma.timeSlotBlock.create).toHaveBeenCalled();
            expect(prisma.auditLog.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        action: "CREATE_TIME_SLOT_BLOCK",
                        entity: "TimeSlotBlock",
                        entityId: "block-created-1",
                    }),
                })
            );
        });
    });
});
