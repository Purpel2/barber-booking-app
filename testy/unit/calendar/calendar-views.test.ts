import { describe, it, expect, vi, beforeEach } from "vitest";
import { getCalendarSalonData } from "@/app/admin/calendar/actions";
import { prisma } from "@/lib/prisma";
import * as permissions from "@/lib/auth/permissions";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        barber: {
            findMany: vi.fn(),
        },
        chair: {
            findMany: vi.fn(),
        },
        reservation: {
            findMany: vi.fn(),
        },
        timeSlotBlock: {
            findMany: vi.fn(),
        },
        barberDayOverride: {
            findMany: vi.fn(),
        },
        salonSettings: {
            findUnique: vi.fn(),
        },
    },
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

describe("Widoki kalendarza: miesiąc, kolorowanie i blokady", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(permissions, "assertPermission").mockResolvedValue(undefined as never);
        vi.mocked(prisma.barberDayOverride.findMany).mockResolvedValue([] as never);
        vi.mocked(prisma.salonSettings.findUnique).mockResolvedValue(null as never);
    });

    it("oś 07:00–20:00 poszerzana przez grafik/nadpisanie dnia (bez konfiguracji godzin salonu)", async () => {
        vi.mocked(prisma.barber.findMany).mockResolvedValue([
            {
                id: "barber-1",
                name: "Jan Barber",
                role: "Barber",
                imageUrl: null,
                breakStartMinute: null,
                breakEndMinute: null,
                defaultChairId: null,
                schedules: [{ dayOfWeek: 1, startMinute: 540, endMinute: 1200, isWorking: true }],
            },
        ] as never);
        vi.mocked(prisma.reservation.findMany).mockResolvedValue([] as never);
        vi.mocked(prisma.timeSlotBlock.findMany).mockResolvedValue([] as never);
        vi.mocked(prisma.barberDayOverride.findMany).mockResolvedValue([
            { barberId: "barber-1", date: "2026-10-26", startMinute: 600, endMinute: 1290, isWorking: true },
        ] as never);

        const data = await getCalendarSalonData("2026-10-26", "day");

        expect(data.timeline).toEqual({ startMinute: 420, endMinute: 1320 });
    });

    it("pobiera dane kalendarza dla widoku miesięcznego z pełnym zakresem siatki (Pn-Nd)", async () => {
        const mockBarbers = [
            {
                id: "barber-1",
                name: "Jan Barber",
                role: "Master Barber",
                imageUrl: null,
                breakStartMinute: 720,
                breakEndMinute: 750,
                defaultChairId: "chair-1",
            },
        ];

        const mockChairs = [
            { id: "chair-1", number: 1, name: "Stanowisko VIP 1" },
            { id: "chair-2", number: 2, name: "Stanowisko 2" },
        ];

        const mockReservations = [
            {
                id: "res-1",
                startTime: new Date("2026-10-15T10:00:00Z"),
                endTime: new Date("2026-10-15T11:00:00Z"),
                status: "CONFIRMED" as const,
                totalPrice: { toNumber: () => 150 },
                paymentMethod: "CASH",
                paymentStatus: "PAID",
                internalNotes: "Klient VIP",
                cancellationReason: null,
                chairId: "chair-1",
                chair: { id: "chair-1", number: 1, name: "Stanowisko VIP 1" },
                user: {
                    id: "user-1",
                    fullName: "Adam Kowalski",
                    email: "adam@example.com",
                    phonePrefix: "+48",
                    phoneBody: "500100200",
                    avatarUrl: null,
                    noShowCount: 0,
                    isBlocked: false,
                    isGuest: false,
                    subscriptions: [{ id: "sub-1", status: "ACTIVE" }],
                },
                barber: {
                    id: "barber-1",
                    name: "Jan Barber",
                    role: "Master",
                    imageUrl: null,
                    breakStartMinute: 720,
                    breakEndMinute: 750,
                    defaultChairId: "chair-1",
                },
                services: [
                    {
                        service: { name: "Strzyżenie Brody", imageUrl: null },
                        duration: 60,
                        priceAtBooking: { toNumber: () => 150 },
                    },
                ],
            },
        ];

        const mockBlocks = [
            {
                id: "block-1",
                scope: "SALON" as const,
                startDate: "2026-10-01",
                endDate: "2026-10-31",
                startMinute: 480,
                endMinute: 600,
                reason: "Prace techniczne rano",
                barberIds: [],
                chairNumbers: [1, 2],
            },
        ];

        vi.mocked(prisma.barber.findMany).mockResolvedValue(mockBarbers as never);
        vi.mocked(prisma.chair.findMany).mockResolvedValue(mockChairs as never);
        vi.mocked(prisma.reservation.findMany).mockResolvedValue(mockReservations as never);
        vi.mocked(prisma.timeSlotBlock.findMany).mockResolvedValue(mockBlocks as never);

        const data = await getCalendarSalonData("2026-10-15", "month");

        expect(data.view).toBe("month");
        expect(data.selectedDate).toBe("2026-10-15");
        expect(prisma.chair.findMany).not.toHaveBeenCalled();
        expect(data).not.toHaveProperty("chairs");
        expect(data.appointments).toHaveLength(1);

        const apt = data.appointments[0];
        expect(apt.user.fullName).toBe("Adam Kowalski");
        expect(apt.user.isVip).toBe(true);
        expect(apt.user.isGuest).toBe(false);
        expect(apt).not.toHaveProperty("chair");

        expect(data.blocks).toHaveLength(1);
        expect(data.blocks[0].scope).toBe("ALL_SALON");
        expect(data.blocks[0].reason).toBe("Prace techniczne rano");

        expect(prisma.timeSlotBlock.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({
                    isActive: true,
                    OR: expect.arrayContaining([
                        expect.objectContaining({ isRecurring: true }),
                    ]),
                }),
            })
        );
    });

    it("poprawnie rozpoznaje gości Walk-in (flaga isGuest, bez mapowania fotela)", async () => {
        const mockWalkInReservation = {
            id: "res-guest-1",
            startTime: new Date("2026-10-26T14:00:00Z"),
            endTime: new Date("2026-10-26T14:45:00Z"),
            status: "COMPLETED" as const,
            totalPrice: { toNumber: () => 120 },
            paymentMethod: "CARD",
            paymentStatus: "PAID",
            internalNotes: "Walk-in bez rezerwacji online",
            cancellationReason: null,
            chairId: "chair-2",
            chair: { id: "chair-2", number: 2, name: "Stanowisko 2" },
            user: {
                id: "guest-user-1",
                fullName: "Marek Nowak",
                email: "guest_123456@guest.freshcut.internal",
                phonePrefix: "+48",
                phoneBody: "600700800",
                avatarUrl: null,
                noShowCount: 0,
                isBlocked: false,
                isGuest: true,
                subscriptions: [],
            },
            barber: {
                id: "barber-1",
                name: "Jan Barber",
                role: "Barber",
                imageUrl: null,
                breakStartMinute: 720,
                breakEndMinute: 750,
                defaultChairId: "chair-1",
            },
            services: [
                {
                    service: { name: "Combo Strzyżenie + Broda", imageUrl: null },
                    duration: 45,
                    priceAtBooking: { toNumber: () => 120 },
                },
            ],
        };

        vi.mocked(prisma.barber.findMany).mockResolvedValue([
            { id: "barber-1", name: "Jan Barber", role: "Barber", imageUrl: null, breakStartMinute: 720, breakEndMinute: 750, defaultChairId: "chair-1" },
        ] as never);
        vi.mocked(prisma.chair.findMany).mockResolvedValue([
            { id: "chair-1", number: 1, name: "Stanowisko 1" },
            { id: "chair-2", number: 2, name: "Stanowisko 2" },
        ] as never);
        vi.mocked(prisma.reservation.findMany).mockResolvedValue([mockWalkInReservation] as never);
        vi.mocked(prisma.timeSlotBlock.findMany).mockResolvedValue([] as never);

        const data = await getCalendarSalonData("2026-10-26", "day");

        expect(data.appointments).toHaveLength(1);
        const apt = data.appointments[0];
        expect(apt.user.isGuest).toBe(true);
        expect(apt.user.isVip).toBe(false);
        expect(apt).not.toHaveProperty("chairId");
        expect(apt.status).toBe("COMPLETED");
        expect(apt.paymentStatus).toBe("PAID");
    });

    it("poprawnie mapuje blokady czasowe barbera (Barber = Fotel 1:1, BARBER scope)", async () => {
        vi.mocked(prisma.barber.findMany).mockResolvedValue([] as never);
        vi.mocked(prisma.chair.findMany).mockResolvedValue([
            { id: "chair-3", number: 3, name: "Stanowisko Brzytwy #3" },
        ] as never);
        vi.mocked(prisma.reservation.findMany).mockResolvedValue([] as never);
        vi.mocked(prisma.timeSlotBlock.findMany).mockResolvedValue([
            {
                id: "block-chair-3",
                scope: "BARBER" as const,
                startDate: "2026-10-26",
                endDate: "2026-10-26",
                startMinute: 600,
                endMinute: 720,
                reason: "Konserwacja fotela hydraulicznego",
                barberIds: ["barber-3"],
            },
        ] as never);

        const data = await getCalendarSalonData("2026-10-26", "day");

        expect(data.blocks).toHaveLength(1);
        expect(data.blocks[0].scope).toBe("BARBER");
        expect(data.blocks[0].barberIds).toEqual(["barber-3"]);
        expect(data.blocks[0].reason).toBe("Konserwacja fotela hydraulicznego");
    });
});
