import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { mockPrisma, sendEmail } = vi.hoisted(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mock klienta Prisma (dowolne modele)
    const mockPrisma: Record<string, any> = {
        barber: { findUnique: vi.fn() },
        reservation: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
        notification: { create: vi.fn() },
        $executeRaw: vi.fn(),
        $transaction: vi.fn(),
    };
    mockPrisma.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(mockPrisma));
    return { mockPrisma, sendEmail: vi.fn() };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: vi.fn() }));
vi.mock("@/lib/notifications/email-dispatcher", () => ({ sendEmail }));
vi.mock("@/lib/settings/public-settings", () => ({ getPublicSalonProfile: vi.fn(async () => null) }));

import { computeRunningLatePlan, previewBarberDayDelay, shiftBarberDayForDelay } from "@/lib/calendar/running-late";

const NOW = new Date("2026-10-26T09:00:00Z");
const schedules = [{ dayOfWeek: 1, isWorking: true, startMinute: 540, endMinute: 720 }];
const upcoming = [
    { id: "b", startTime: new Date("2026-10-26T09:30:00Z"), endTime: new Date("2026-10-26T10:15:00Z"), userId: "u-b", user: { fullName: "Adam", email: "adam@example.pl" } },
    { id: "c", startTime: new Date("2026-10-26T10:30:00Z"), endTime: new Date("2026-10-26T11:00:00Z"), userId: "u-c", user: { fullName: "Bartek", email: null } },
];

beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    mockPrisma.barber.findUnique.mockResolvedValue({ id: "barber-1", name: "Jan", schedules });
    mockPrisma.reservation.findFirst.mockResolvedValue({ id: "a", endTime: new Date("2026-10-26T09:30:00Z") });
    mockPrisma.reservation.findMany.mockResolvedValue(upcoming);
    sendEmail.mockResolvedValue({ success: true });
});
afterEach(() => vi.useRealTimers());

describe("computeRunningLatePlan", () => {
    it("liczy nowe godziny, e-maile i wyjście poza grafik", () => {
        const plan = computeRunningLatePlan({ minutes: 15, today: "2026-10-26", inProgress: { id: "a" }, upcoming, schedules });
        expect(plan.extendedInProgressId).toBe("a");
        expect(plan.shifts.map((s) => [s.reservationId, s.oldTime, s.newTime, s.emailEligible])).toEqual([
            ["b", "10:30", "10:45", true],
            ["c", "11:30", "11:45", false],
        ]);
        expect(plan.emailCount).toBe(1);
        expect(plan.overflowAfterWorkEnd).toEqual(["c"]);
    });
});

describe("podgląd = wykonanie (dry-run accuracy)", () => {
    it("podgląd nic nie zapisuje i nie wysyła", async () => {
        await previewBarberDayDelay({ barberId: "barber-1", minutes: 15 });
        expect(mockPrisma.reservation.update).not.toHaveBeenCalled();
        expect(sendEmail).not.toHaveBeenCalled();
        expect(mockPrisma.notification.create).not.toHaveBeenCalled();
    });

    it("te same wizyty, godziny, e-maile i przekroczenia grafiku co w zapisie", async () => {
        const preview = await previewBarberDayDelay({ barberId: "barber-1", minutes: 15 });
        const result = await shiftBarberDayForDelay({ barberId: "barber-1", minutes: 15, actorUserId: "u", source: "MY_CHAIR" });

        expect(result.shifted.map((s) => [s.reservationId, s.oldTime, s.newTime])).toEqual(preview.shifts.map((s) => [s.reservationId, s.oldTime, s.newTime]));
        expect(result.shifted.filter((s) => s.notified === "EMAIL").length).toBe(preview.emailCount);
        expect(result.overflowAfterWorkEnd).toEqual(preview.overflowAfterWorkEnd);
        expect(result.extendedInProgressId).toBe(preview.extendedInProgressId);
    });

    it("odrzuca niedozwoloną liczbę minut także w podglądzie", async () => {
        await expect(previewBarberDayDelay({ barberId: "barber-1", minutes: 7 })).rejects.toThrow("Nieprawidłowa wartość opóźnienia.");
    });
});
