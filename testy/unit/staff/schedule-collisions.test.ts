import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { findScheduleCollisions } from "@/lib/staff/schedule-collisions";

afterEach(() => vi.restoreAllMocks());

describe("Kolizje zmiany grafiku z wizytami", () => {
    const at = (hhmm: string, minutes: number) => {
        const start = new Date(`2026-12-07T${hhmm}:00+01:00`);
        return { start, end: new Date(start.getTime() + minutes * 60_000) };
    };
    const res = (id: string, hhmm: string, minutes: number) => ({ id, clientName: `Klient ${id}`, startTime: at(hhmm, minutes).start, endTime: at(hhmm, minutes).end });

    it("wizyty poza godzinami, w przerwie i w dniu wolnym", () => {
        const reservations = [res("a", "08:30", 30), res("b", "12:15", 30), res("c", "15:00", 30), res("d", "17:45", 30)];
        const out = findScheduleCollisions(reservations, [{ dayOfWeek: 1, isWorking: true, startMinute: 540, endMinute: 1080, breaks: [{ startMinute: 720, endMinute: 750, name: "Obiad" }] }], new Set());
        expect(out.map((c) => c.reservationId)).toEqual(["a", "b", "d"]);
        expect(out[0].reason).toContain("Poza godzinami pracy 09:00–18:00");
        expect(out[1].reason).toContain("Obiad");

        const off = findScheduleCollisions([res("c", "15:00", 30)], [{ dayOfWeek: 1, isWorking: false, startMinute: 0, endMinute: 0 }], new Set());
        expect(off[0].reason).toBe("Dzień wolny w nowym grafiku");
    });

    it("dzień z wyjątkiem grafiku i dni bez zmian są pomijane", () => {
        const r = [res("a", "08:30", 30)];
        expect(findScheduleCollisions(r, [{ dayOfWeek: 1, isWorking: false, startMinute: 0, endMinute: 0 }], new Set(["2026-12-07"]))).toEqual([]);
        expect(findScheduleCollisions(r, [{ dayOfWeek: 2, isWorking: false, startMinute: 0, endMinute: 0 }], new Set())).toEqual([]);
    });
});
