import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { getAdminDashboardData } from "@/app/admin/actions";
import { prisma } from "@/lib/prisma";
import * as permissionsModule from "@/lib/auth/permissions";
import { resolveAnalyticsRange } from "@/lib/admin/salon-analytics";
import { buildBarberTimelines, computeTodayCounts, type TodayBoardBarberInput } from "@/lib/admin/today-board";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        reservation: { findMany: vi.fn(), groupBy: vi.fn() },
        transaction: { findMany: vi.fn() },
        userSubscription: { count: vi.fn() },
        barber: { findMany: vi.fn() },
    },
}));

vi.mock("@/lib/auth/permissions", () => ({
    getCurrentAuthUser: vi.fn(),
    hasPermission: vi.fn(),
    assertPermission: vi.fn(),
}));

const FIXED_NOW = new Date("2026-11-20T13:00:00Z");
const at = (hhmm: string) => new Date(`2026-11-20T${hhmm}:00+01:00`);

const barberRow = {
    id: "b-1",
    name: "Piotr",
    imageUrl: "",
    breakStartMinute: null,
    breakEndMinute: null,
    schedules: [{ startMinute: 540, endMinute: 1080, isWorking: true, breaks: [] }],
    dayOverrides: [],
    daysOff: [],
};

function mockQueries(opts: {
    period?: unknown[];
    today?: unknown[];
    risky?: unknown[];
}) {
    vi.mocked(prisma.reservation.findMany)
        .mockResolvedValueOnce((opts.period ?? []) as never)
        .mockResolvedValueOnce([] as never)
        .mockResolvedValueOnce((opts.today ?? []) as never);
    vi.mocked(prisma.transaction.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.userSubscription.count).mockResolvedValue(3);
    vi.mocked(prisma.barber.findMany).mockResolvedValue([barberRow] as never);
    vi.mocked(prisma.reservation.groupBy).mockResolvedValue((opts.risky ?? []) as never);
}

const periodReservation = {
    id: "res-1",
    startTime: at("10:00"),
    endTime: at("11:00"),
    createdAt: at("08:00"),
    status: "COMPLETED",
    totalPrice: 150,
    userId: "client-1",
    user: { id: "client-1", fullName: "Jan Kowalski", email: "jan@test.pl", avatarUrl: null },
    barberId: "b-1",
    barber: { id: "b-1", name: "Piotr", imageUrl: null },
    services: [{ service: { name: "Strzyżenie" }, priceAtBooking: 150 }],
    paymentStatus: "PAID",
    paymentMethod: "ONLINE",
};

describe("Pulpit 'Dziś' (getAdminDashboardData)", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(FIXED_NOW);
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("liczy KPI z deltą dla osoby z VIEW_FINANCES", async () => {
        vi.mocked(permissionsModule.getCurrentAuthUser).mockResolvedValue({ id: "admin", role: "ADMIN" } as never);
        vi.mocked(permissionsModule.hasPermission).mockReturnValue(true);
        mockQueries({ period: [periodReservation] });

        const result = await getAdminDashboardData({ range: "today" });

        expect(result.range).toBe("today");
        expect(result.canViewFinances).toBe(true);
        expect(result.kpi.totalRevenue).toBe(150);
        expect(result.kpi.completedAppointments).toBe(1);
        expect(result.kpi.metrics.revenue.deltaPercent).toBe(100);
        expect(result.kpi.metrics.revenue.isRestricted).toBe(false);
        expect(result.kpi.activeSubscriptionsCount).toBe(3);
    });

    it("maskuje kwoty (także w metrics.value) bez VIEW_FINANCES, zostawiając dane operacyjne", async () => {
        vi.mocked(permissionsModule.getCurrentAuthUser).mockResolvedValue({ id: "staff", role: "STAFF" } as never);
        vi.mocked(permissionsModule.hasPermission).mockImplementation((_u, perm) => perm === "VIEW_SALON_CALENDAR");
        mockQueries({ period: [periodReservation] });

        const result = await getAdminDashboardData({ range: "week" });

        expect(result.range).toBe("week");
        expect(result.kpi.totalRevenue).toBe(0);
        expect(result.kpi.metrics.revenue.value).toBe(0);
        expect(result.kpi.metrics.revenue.sparkline).toEqual([]);
        expect(result.kpi.metrics.averageTicket.isRestricted).toBe(true);
        expect(result.kpi.completedAppointments).toBe(1);
        expect(result.kpi.activeClientsCount).toBe(1);
        expect(result.permissions.canManageAppointments).toBe(false);
    });

    it("odmawia dostępu klientowi", async () => {
        vi.mocked(permissionsModule.getCurrentAuthUser).mockResolvedValue({ id: "c", role: "CLIENT" } as never);
        await expect(getAdminDashboardData({ range: "today" })).rejects.toThrow();
    });

    it("buduje oś barbera, liczniki dnia i akcje 1-klik (rozlicz, no-show; bez alertów magazynu)", async () => {
        vi.mocked(permissionsModule.getCurrentAuthUser).mockResolvedValue({ id: "admin", role: "ADMIN" } as never);
        vi.mocked(permissionsModule.hasPermission).mockReturnValue(true);

        const base = { barberId: "b-1", services: [{ service: { name: "Combo" } }], paymentStatus: "PENDING" };
        mockQueries({
            today: [
                { ...base, id: "res-unsettled", userId: "u-1", startTime: at("11:00"), endTime: at("12:00"), status: "CONFIRMED", user: { fullName: "Adam Nowak" } },
                { ...base, id: "res-done", userId: "u-2", startTime: at("12:00"), endTime: at("13:00"), status: "COMPLETED", user: { fullName: "Ewa Lis" } },
                { ...base, id: "res-next", userId: "u-risky", startTime: at("15:00"), endTime: at("16:00"), status: "CONFIRMED", user: { fullName: "Marek Ryzyko" } },
                { ...base, id: "res-cancel", userId: "u-4", startTime: at("16:00"), endTime: at("17:00"), status: "CANCELLED", user: { fullName: "X" } },
            ],
            risky: [{ userId: "u-risky", _count: { id: 2 } }],
        });

        const result = await getAdminDashboardData({ range: "today" });
        const { today } = result;

        expect(today.date).toBe("2026-11-20");
        expect(today.nowTime).toBe("14:00");
        expect(today.counts).toMatchObject({ appointments: 3, completed: 1, upcoming: 1, cancellations: 1, toSettle: 1 });

        const piotr = today.barbers[0];
        expect(piotr.slots.map((s) => s.id)).toEqual(["res-unsettled", "res-done", "res-next"]);
        expect(piotr.slots[0].needsCheckout).toBe(true);
        expect(piotr.nowState).toBe("FREE");
        expect(piotr.freeUntil).toBe("15:00");
        expect(piotr.next?.reservationId).toBe("res-next");
        expect(piotr.utilizationPercent).toBe(33);
        expect(today.timeline).toEqual({ startMinute: 540, endMinute: 1080 });

        const unsettled = result.attentionItems.find((a) => a.type === "UNSETTLED_VISIT");
        expect(unsettled?.action.kind).toBe("checkout");
        expect(unsettled?.targets?.[0].reservationId).toBe("res-unsettled");

        const risk = result.attentionItems.find((a) => a.type === "NO_SHOW_RISK");
        expect(risk?.targets?.map((t) => t.reservationId)).toEqual(["res-next"]);

        expect(result.attentionItems.map((a) => a.type).sort()).toEqual(["NO_SHOW_RISK", "UNSETTLED_VISIT"]);
        expect(result).not.toHaveProperty("inventoryAlerts");
    });
});

describe("today-board (logika czysta)", () => {
    const barber = (over: Partial<TodayBoardBarberInput> = {}): TodayBoardBarberInput => ({
        id: "b",
        name: "B",
        imageUrl: null,
        breakStartMinute: 720,
        breakEndMinute: 750,
        schedule: { startMinute: 540, endMinute: 1020, isWorking: true, breaks: [] },
        override: null,
        isDayOff: false,
        ...over,
    });

    it("rozpoznaje przerwę, dzień wolny i nadpisanie dnia", () => {
        const [onBreak] = buildBarberTimelines({ barbers: [barber()], reservations: [], nowMinute: 730, dayOfWeek: 5 });
        expect(onBreak.nowState).toBe("BREAK");

        const [off] = buildBarberTimelines({ barbers: [barber({ isDayOff: true })], reservations: [], nowMinute: 600, dayOfWeek: 5 });
        expect(off.nowState).toBe("OFF");

        const [late] = buildBarberTimelines({
            barbers: [barber({ override: { startMinute: 720, endMinute: 1200, isWorking: true } })],
            reservations: [],
            nowMinute: 600,
            dayOfWeek: 5,
        });
        expect(late.nowState).toBe("BEFORE_SHIFT");
        expect(late.workEndMinute).toBe(1200);
    });

    it("IN_PROGRESS = zajęty nawet po planowanym końcu; liczy się do rozliczenia", () => {
        const reservations = [
            { id: "r", barberId: "b", startMinute: 600, endMinute: 660, status: "IN_PROGRESS", paymentStatus: null, clientName: "K", serviceName: "S" },
        ];
        const [t] = buildBarberTimelines({ barbers: [barber()], reservations, nowMinute: 670, dayOfWeek: 5 });
        expect(t.nowState).toBe("BUSY");
        expect(t.current?.reservationId).toBe("r");
        expect(computeTodayCounts(reservations, 670)).toMatchObject({ inProgress: 1, toSettle: 1 });
    });
});

describe("resolveAnalyticsRange (strefa Europe/Warsaw)", () => {
    it("'dziś' tuż po północy w Warszawie zaczyna się od 23:00 UTC poprzedniego dnia", () => {
        const r = resolveAnalyticsRange({ range: "today" }, new Date("2026-11-20T23:30:00Z"));
        expect(r.from.toISOString()).toBe("2026-11-20T23:00:00.000Z");
        expect(r.to.toISOString()).toBe("2026-11-21T23:00:00.000Z");
    });

    it("tydzień zaczyna się w poniedziałek", () => {
        const r = resolveAnalyticsRange({ range: "week" }, new Date("2026-11-20T12:00:00Z"));
        expect(r.from.toISOString()).toBe("2026-11-15T23:00:00.000Z");
        expect(r.prevFrom.toISOString()).toBe("2026-11-08T23:00:00.000Z");
    });
});
