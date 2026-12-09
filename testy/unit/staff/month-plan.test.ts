/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        barber: { findMany: vi.fn() },
        barberSchedule: { findMany: vi.fn() },
        barberDayOverride: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
        barberDayOff: { findMany: vi.fn() },
        reservation: { findMany: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
        reservationChangeOffer: { findUnique: vi.fn(), update: vi.fn() },
        $executeRaw: vi.fn(),
    };
    db.$transaction = vi.fn(async (fn: any) => fn(db));
    return { db, audit: vi.fn(), notify: vi.fn(), refund: vi.fn(), revert: vi.fn(), event: vi.fn() };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn(async () => ({ id: "u_admin", role: "ADMIN", customPermissions: [] })) }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: h.audit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const OPEN = Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i + 1, isOpen: i < 6, openMinute: 480, closeMinute: 1200 }));
vi.mock("@/lib/settings/opening-hours", async (orig) => ({ ...(await orig<any>()), getSalonOpeningHours: vi.fn(async () => OPEN) }));
vi.mock("@/lib/reservations/notify-change-offer", () => ({ notifyClientWithChangeOffer: h.notify }));
vi.mock("@/lib/finance/refund-core", () => ({ refundOnlineCancellation: h.refund }));
vi.mock("@/lib/membership/subscription-benefits", () => ({ revertSubscriptionUsage: h.revert }));
vi.mock("@/lib/notifications/events", () => ({ notifyEvent: h.event }));
vi.mock("@/lib/security/rate-limit", () => ({ clientIp: async () => "1.1.1.1", consumeRateLimit: async () => ({ allowed: true, retryAfterSeconds: 0 }), rateLimitKey: (...p: string[]) => p.join(":") }));

import { parseShiftBreaks, clipBreaksToShift, validateShiftBreaks } from "@/lib/staff/shift-breaks";
import { resolveDailySchedule } from "@/lib/staff/schedules";
import {
    cellKey,
    collisionReason,
    diffMonthPlan,
    effectiveDay,
    extendToFit,
    monthChecksum,
    monthDays,
    normalizeCell,
    repeatByWeeks,
    type PlanCell,
    type WeeklyDay,
} from "@/lib/staff/month-plan";
import { saveMonthPlanAction } from "@/app/admin/staff/month-plan-actions";

beforeEach(() => {
    vi.clearAllMocks();
    h.db.$transaction.mockImplementation(async (fn: any) => fn(h.db));
});

const barber = { id: "b1", name: "Kuba", isActive: true, breakStartMinute: 720, breakEndMinute: 750 };
const weeklyRow = { isWorking: true, startMinute: 540, endMinute: 1080, breaks: [{ id: "w1", startMinute: 780, endMinute: 810, name: "Obiad" }] };

describe("Przerwy w wyjątku dnia", () => {
    const base = { barberId: "b1", dateStr: "2026-12-02", barber, dayOffs: [], substitution: null, weeklySchedule: weeklyRow, openingHours: OPEN as any };
    it("wyjątek bez własnych przerw bierze przerwy z grafiku stałego (przycięte do godzin)", () => {
        const r = resolveDailySchedule({ ...base, dayOverride: { isWorking: true, startMinute: 480, endMinute: 960 } });
        expect(r.workHours).toEqual({ startMinute: 480, endMinute: 960 });
        expect(r.breaks).toEqual([expect.objectContaining({ startMinute: 780, endMinute: 810 })]);
    });
    it("wyjątek z szablonu ma własne przerwy; pusta lista = świadomie bez przerw", () => {
        const own = resolveDailySchedule({ ...base, dayOverride: { isWorking: true, startMinute: 720, endMinute: 1200, breaks: [{ startMinute: 930, endMinute: 960, name: "Przerwa" }] } });
        expect(own.breaks.map((b) => b.startMinute)).toEqual([930]);
        const none = resolveDailySchedule({ ...base, weeklySchedule: { ...weeklyRow, breaks: [] }, dayOverride: { isWorking: true, startMinute: 480, endMinute: 960, breaks: [] } });
        expect(none.breaks).toEqual([]);
    });
    it("walidacja JSON przerw", () => {
        expect(parseShiftBreaks(null)).toBeNull();
        expect(parseShiftBreaks([{ startMinute: 700, endMinute: 690 }, { startMinute: 720, endMinute: 750 }, "x"])).toEqual([{ startMinute: 720, endMinute: 750, name: "Przerwa" }]);
        expect(clipBreaksToShift([{ startMinute: 700, endMinute: 760, name: "P" }], 720, 900)).toEqual([{ startMinute: 720, endMinute: 760, name: "P" }]);
        expect(validateShiftBreaks([{ startMinute: 700, endMinute: 760, name: "P" }], 720, 900)).toMatch(/mieścić/);
    });
});

const weekly: WeeklyDay = { isWorking: true, startMinute: 540, endMinute: 1080, breaks: [{ startMinute: 780, endMinute: 810, name: "Obiad" }] };
const morning: PlanCell = { kind: "SHIFT", startMinute: 480, endMinute: 960, breaks: [{ startMinute: 720, endMinute: 750, name: "Przerwa" }], templateId: "shift_morning" };

describe("Plan miesiąca: tylko odstępstwa od grafiku stałego", () => {
    it("dni miesiąca z dniem tygodnia i weekendem", () => {
        const d = monthDays("2026-12");
        expect(d).toHaveLength(31);
        expect(d[0]).toEqual({ date: "2026-12-01", day: 1, dayOfWeek: 2, isWeekend: false });
        expect(d.find((x) => x.day === 5)?.isWeekend).toBe(true);
    });
    it("komórka równa grafikowi stałemu = brak wyjątku", () => {
        expect(normalizeCell({ kind: "SHIFT", startMinute: 540, endMinute: 1080, breaks: weekly.breaks, templateId: null }, weekly)).toEqual({ kind: "DEFAULT" });
        expect(normalizeCell({ kind: "OFF" }, { ...weekly, isWorking: false })).toEqual({ kind: "DEFAULT" });
    });
    it("diff: zapis zmienionych, usunięcie przywróconych do grafiku stałego, bez zmian – nic", () => {
        const k1 = cellKey("b1", "2026-12-01");
        const k2 = cellKey("b1", "2026-12-02");
        const k3 = cellKey("b1", "2026-12-03");
        const d = diffMonthPlan({
            current: { [k2]: morning, [k3]: morning },
            plan: { [k1]: morning, [k2]: { kind: "DEFAULT" }, [k3]: morning },
            weeklyFor: () => weekly,
        });
        expect(d.writes).toEqual([{ barberId: "b1", date: "2026-12-01", isWorking: true, startMinute: 480, endMinute: 960, breaks: morning.kind === "SHIFT" ? morning.breaks : [], templateId: "shift_morning" }]);
        expect(d.deletes).toEqual([{ barberId: "b1", date: "2026-12-02" }]);
        expect(d.changedKeys).toEqual([k1, k2]);
    });
    it("godziny salonu przycinają zmianę (ostrzeżenie w komórce)", () => {
        const e = effectiveDay({ kind: "SHIFT", startMinute: 420, endMinute: 960, breaks: [], templateId: null }, weekly, OPEN as any, 2);
        expect(e).toMatchObject({ isWorking: true, startMinute: 480, endMinute: 960, clamped: true });
        expect(effectiveDay({ kind: "DEFAULT" }, weekly, OPEN as any, 7)).toMatchObject({ isWorking: false, salonClosed: true });
        expect(effectiveDay({ kind: "SHIFT", startMinute: 480, endMinute: 780, breaks: [], templateId: null }, weekly, OPEN as any, 7)).toMatchObject({ isWorking: true, startMinute: 480, endMinute: 780, clamped: false, salonClosed: true });
    });
    it("kolizja: wizyta 17:00 przy zmianie do 16:00, w przerwie, w dniu wolnym", () => {
        const day = effectiveDay(morning, weekly, OPEN as any, 2);
        expect(collisionReason(day, { startMinute: 1020, endMinute: 1050 })).toBe("OUTSIDE_HOURS");
        expect(collisionReason(day, { startMinute: 730, endMinute: 760 })).toBe("BREAK");
        expect(collisionReason(effectiveDay({ kind: "OFF" }, weekly, OPEN as any, 2), { startMinute: 600, endMinute: 630 })).toBe("OFF");
        expect(collisionReason(day, { startMinute: 600, endMinute: 630 })).toBeNull();
    });
    it("„Zostaw”: zmiana wydłużona tak, by wizyta zmieściła się w całości; przerwa na wizycie usunięta", () => {
        const day = effectiveDay(morning, weekly, OPEN as any, 2);
        expect(extendToFit(day, [{ startMinute: 1020, endMinute: 1065 }], "shift_morning")).toEqual({ kind: "SHIFT", startMinute: 480, endMinute: 1065, breaks: [{ startMinute: 720, endMinute: 750, name: "Przerwa" }], templateId: "shift_morning" });
        expect(extendToFit(day, [{ startMinute: 730, endMinute: 760 }])).toMatchObject({ breaks: [] });
        expect(extendToFit(effectiveDay({ kind: "OFF" }, weekly, OPEN as any, 2), [{ startMinute: 600, endMinute: 645 }])).toMatchObject({ startMinute: 600, endMinute: 645 });
    });
    it("kopiowanie z poprzedniego miesiąca zachowuje dni tygodnia (−28 dni), wzór się powtarza", () => {
        const prev = { [cellKey("b1", "2026-11-03")]: morning, [cellKey("b1", "2026-11-04")]: { kind: "OFF" } as PlanCell };
        const out = repeatByWeeks({ month: "2026-12", barberIds: ["b1"], weeks: 4, fromDate: "2026-12-01", plan: {}, previous: prev });
        expect(out[cellKey("b1", "2026-12-01")]).toEqual(morning);
        expect(out[cellKey("b1", "2026-12-02")]).toEqual({ kind: "OFF" });
        expect(out[cellKey("b1", "2026-12-29")]).toEqual(morning);
        expect(out[cellKey("b1", "2026-12-03")]).toEqual({ kind: "DEFAULT" });
    });
    it("suma kontrolna niezależna od kolejności, zmienia się przy zmianie godzin", () => {
        const a = { barberId: "b1", date: "2026-12-01", isWorking: true, startMinute: 480, endMinute: 960, breaks: null };
        const b = { ...a, date: "2026-12-02" };
        expect(monthChecksum([a, b])).toBe(monthChecksum([b, a]));
        expect(monthChecksum([a, b])).not.toBe(monthChecksum([a, { ...b, endMinute: 1000 }]));
    });
});

describe("saveMonthPlanAction", () => {
    const month = "2099-12";
    const date = "2099-12-01";
    const setup = (overrides: any[] = []) => {
        h.db.barber.findMany.mockResolvedValue([{ id: "b1", name: "Kuba", imageUrl: null }]);
        h.db.barberSchedule.findMany.mockResolvedValue([{ barberId: "b1", dayOfWeek: 2, isWorking: true, startMinute: 540, endMinute: 1080, breaks: [] }]);
        h.db.barberDayOverride.findMany.mockResolvedValue(overrides);
        h.db.barberDayOff.findMany.mockResolvedValue([]);
        h.db.reservation.findMany.mockResolvedValue([
            { id: "r17", barberId: "b1", startTime: new Date("2099-12-01T16:00:00Z"), user: { fullName: "Jan" }, services: [{ duration: 30 }] },
        ]);
    };
    const plan = { [cellKey("b1", date)]: { kind: "SHIFT", startMinute: 480, endMinute: 960, breaks: [], templateId: null } as PlanCell };

    it("wizyta 17:00 poza nową zmianą 8–16: brak zapisu, lista kolizji", async () => {
        setup();
        const res = await saveMonthPlanAction({ month, checksum: monthChecksum([]), plan });
        expect(res).toMatchObject({ success: false, code: "COLLISIONS", collisions: [expect.objectContaining({ id: "r17", reason: "OUTSIDE_HOURS", startMinute: 1020 })] });
        expect(h.db.barberDayOverride.createMany).not.toHaveBeenCalled();
        expect(h.db.$executeRaw).toHaveBeenCalled();
    });
    it("„Zostaw”: zmiana wydłużona do końca wizyty i zapisana", async () => {
        setup();
        const res = await saveMonthPlanAction({ month, checksum: monthChecksum([]), plan, resolutions: { r17: "KEEP" } });
        expect(res).toMatchObject({ success: true, saved: 1 });
        expect(h.db.barberDayOverride.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ barberId: "b1", date, startMinute: 480, endMinute: 1050, isWorking: true })] });
        expect(h.notify).not.toHaveBeenCalled();
    });
    it("„Powiadom”: zapis bez wydłużenia + propozycja dla klienta po zapisie", async () => {
        setup();
        h.notify.mockResolvedValue({ success: true, channel: "EMAIL" });
        const res = await saveMonthPlanAction({ month, checksum: monthChecksum([]), plan, resolutions: { r17: "NOTIFY" } });
        expect(res).toMatchObject({ success: true, notified: 1 });
        expect(h.db.barberDayOverride.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ endMinute: 960 })] });
        expect(h.notify).toHaveBeenCalledWith(expect.objectContaining({ reservationId: "r17", adminId: "u_admin" }));
    });
    it("grafik zmieniony w międzyczasie (inna suma kontrolna) – konflikt, bez zapisu", async () => {
        setup([{ barberId: "b1", date: "2099-12-05", isWorking: false, startMinute: 0, endMinute: 0, breaks: null, templateId: null }]);
        const res = await saveMonthPlanAction({ month, checksum: monthChecksum([]), plan, resolutions: { r17: "KEEP" } });
        expect(res).toMatchObject({ success: false, code: "CONFLICT" });
        expect(h.db.barberDayOverride.createMany).not.toHaveBeenCalled();
    });
    it("odrzuca dni z przeszłości i spoza miesiąca", async () => {
        expect(await saveMonthPlanAction({ month: "2020-01", checksum: "x", plan: { [cellKey("b1", "2020-01-02")]: { kind: "OFF" } } })).toMatchObject({ code: "INVALID" });
        expect(await saveMonthPlanAction({ month, checksum: "x", plan: { [cellKey("b1", "2099-11-30")]: { kind: "OFF" } } })).toMatchObject({ code: "INVALID" });
    });
});
