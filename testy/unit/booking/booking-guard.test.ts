import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { findBookingConflict } from "@/lib/booking/booking-guard";
import type { BlockedRangesResult } from "@/lib/calendar/blocked-slots";

describe("Walidacja terminu rezerwacji online", () => {
    const schedule = {
        isDayOff: false,
        workHours: { startMinute: 540, endMinute: 1080 },
        breaks: [{ startMinute: 720, endMinute: 750, name: "Lunch" }],
        partialDayOffRanges: [{ startMinute: 960, endMinute: 1020 }],
    };
    const noBlocks: BlockedRangesResult = { isHoliday: false, holidayName: null, blockedRanges: [] };

    it("wolny termin", () => {
        expect(findBookingConflict({ startMinute: 600, endMinute: 630, schedule, blocked: noBlocks })).toBeNull();
    });
    it("przerwa, urlop częściowy, poza godzinami, dzień wolny, święto", () => {
        expect(findBookingConflict({ startMinute: 700, endMinute: 730, schedule, blocked: noBlocks })).toMatch(/przerwą/);
        expect(findBookingConflict({ startMinute: 990, endMinute: 1020, schedule, blocked: noBlocks })).toMatch(/niedostępny/);
        expect(findBookingConflict({ startMinute: 1060, endMinute: 1090, schedule, blocked: noBlocks })).toMatch(/godziny pracy/);
        expect(findBookingConflict({ startMinute: 600, endMinute: 630, schedule: { ...schedule, isDayOff: true }, blocked: noBlocks })).toMatch(/nie pracuje/);
        expect(findBookingConflict({ startMinute: 600, endMinute: 630, schedule, blocked: { ...noBlocks, isHoliday: true, holidayName: "Wigilia" } })).toMatch(/Wigilia/);
    });
    it("blokada TimeSlotBlock (np. przerwa 15 min z Mojego fotela)", () => {
        const blocked = { ...noBlocks, blockedRanges: [{ startMinute: 615, endMinute: 630, reason: "Przerwa 15 min" }] };
        expect(findBookingConflict({ startMinute: 600, endMinute: 630, schedule, blocked })).toMatch(/Przerwa 15 min/);
        expect(findBookingConflict({ startMinute: 630, endMinute: 660, schedule, blocked })).toBeNull();
    });
});
