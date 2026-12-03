import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { buildDayGrid, collectBusyRanges } from "@/lib/booking/availability";

const FUTURE = "2030-01-07";
const pastNow = new Date("2029-12-01T10:00:00Z");

describe("Siatka slotów (jedno źródło przerw)", () => {
    it("przerwa z grafiku blokuje start; brak przerwy = brak domyślnego 12:00", () => {
        const withBreak = buildDayGrid({ dateStr: FUTURE, workHours: { startMinute: 600, endMinute: 780 }, busy: [{ start: 720, end: 750 }], durationNeeded: 30, now: pastNow });
        expect(withBreak.slotsUnavailableByReservation).toEqual(["12:00", "12:15"]);
        expect(withBreak.slotsUnavailableByDuration).toEqual(["11:45", "12:45"]);

        const noBreak = buildDayGrid({ dateStr: FUTURE, workHours: { startMinute: 600, endMinute: 780 }, busy: [], durationNeeded: 30, now: pastNow });
        expect(noBreak.unavailableSlots).toEqual(["12:45"]);
    });

    it("dzisiejsze minione sloty", () => {
        const now = new Date("2030-01-07T09:20:00Z");
        const g = buildDayGrid({ dateStr: FUTURE, workHours: { startMinute: 600, endMinute: 690 }, busy: [], durationNeeded: 15, now });
        expect(g.pastSlots).toEqual(["10:00", "10:15"]);
        expect(g.allPassedForToday).toBe(false);
    });

    it("zbiera przerwy BarberBreak, częściowe urlopy i blokady TimeSlotBlock", () => {
        const busy = collectBusyRanges(
            { breaks: [{ startMinute: 720, endMinute: 750, name: "Obiad" }], partialDayOffRanges: [{ startMinute: 900, endMinute: 960 }] },
            { isHoliday: false, holidayName: null, blockedRanges: [{ startMinute: 600, endMinute: 660, reason: "Serwis" }] },
            [{ startTime: new Date("2030-01-07T09:00:00Z"), endTime: new Date("2030-01-07T09:45:00Z") }],
            FUTURE
        );
        expect(busy).toEqual([
            { start: 600, end: 645 },
            { start: 720, end: 750 },
            { start: 900, end: 960 },
            { start: 600, end: 660 },
        ]);
    });
});
