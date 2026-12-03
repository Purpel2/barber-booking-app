import { describe, it, expect } from "vitest";
import { CALENDAR_BASE_AXIS, computeCalendarAxis, isOutsideOpening, partitionByAxis } from "@/lib/calendar/timeline";

describe("Oś kalendarza co najmniej 07:00–20:00", () => {
    it("bez okien = stała oś 07–20; wizyty nie poszerzają osi", () => {
        expect(computeCalendarAxis([])).toEqual(CALENDAR_BASE_AXIS);
        expect(computeCalendarAxis([{ startMinute: 540, endMinute: 1080 }])).toEqual({ startMinute: 420, endMinute: 1200 });
    });
    it("poszerza się przez godziny salonu przed 07:00 / po 20:00 (zaokrąglenie do pełnych godzin)", () => {
        expect(computeCalendarAxis([{ startMinute: 390, endMinute: 1230 }])).toEqual({ startMinute: 360, endMinute: 1260 });
    });
    it("ignoruje okno „bez ograniczeń” 00:00–24:00 (brak konfiguracji godzin)", () => {
        expect(computeCalendarAxis([{ startMinute: 0, endMinute: 1440 }])).toEqual(CALENDAR_BASE_AXIS);
    });
    it("dzieli wizyty na przed / w osi / po osi", () => {
        const items = [{ m: 360 }, { m: 420 }, { m: 1190 }, { m: 1200 }, { m: 1300 }];
        const p = partitionByAxis(items, (i) => i.m, CALENDAR_BASE_AXIS);
        expect(p.before.map((i) => i.m)).toEqual([360]);
        expect(p.inside.map((i) => i.m)).toEqual([420, 1190]);
        expect(p.after.map((i) => i.m)).toEqual([1200, 1300]);
    });
    it("cieniuje sloty poza godzinami otwarcia i cały dzień zamknięty", () => {
        const open = { isOpen: true, openMinute: 540, closeMinute: 1200 };
        expect(isOutsideOpening(420, open)).toBe(true);
        expect(isOutsideOpening(525, open)).toBe(true);
        expect(isOutsideOpening(540, open)).toBe(false);
        expect(isOutsideOpening(1185, open)).toBe(false);
        expect(isOutsideOpening(600, { ...open, isOpen: false })).toBe(true);
        expect(isOutsideOpening(600, undefined)).toBe(false);
    });
});
