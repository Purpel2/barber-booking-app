import { describe, it, expect } from "vitest";
import { buildBlockDates, describeBlock, type BlockFormState } from "@/lib/calendar/block-form";

describe("Formularz blokady czasu", () => {
    const base: BlockFormState = { mode: "ONCE", date: "2026-12-01", rangeFrom: "2026-12-01", rangeTo: "2026-12-05", weekdays: [], weeklyFrom: "2026-12-01", weeklyUntil: "", isAllDay: false, startMinute: 720, endMinute: 780 };
    it("jednorazowo / zakres / co tydzień z końcem i bez końca", () => {
        expect(buildBlockDates(base)).toMatchObject({ startDate: "2026-12-01", endDate: "2026-12-01", daysOfWeek: [], isRecurring: false });
        expect(buildBlockDates({ ...base, mode: "RANGE" })).toMatchObject({ startDate: "2026-12-01", endDate: "2026-12-05" });
        expect(buildBlockDates({ ...base, mode: "WEEKLY", weekdays: [3, 1], weeklyUntil: "2026-12-31" })).toMatchObject({ startDate: "2026-12-01", endDate: "2026-12-31", daysOfWeek: [1, 3], isRecurring: true });
        expect(buildBlockDates({ ...base, mode: "WEEKLY", weekdays: [5] })).toMatchObject({ startDate: undefined, daysOfWeek: [5], isRecurring: true });
    });
    it("walidacja i cały dzień", () => {
        expect(buildBlockDates({ ...base, endMinute: 700 })).toEqual({ error: expect.stringMatching(/zakończenia/) });
        expect(buildBlockDates({ ...base, mode: "RANGE", rangeTo: "2026-11-30" })).toEqual({ error: expect.stringMatching(/końcowa/) });
        expect(buildBlockDates({ ...base, mode: "WEEKLY" })).toEqual({ error: expect.stringMatching(/dzień tygodnia/) });
        expect(buildBlockDates({ ...base, isAllDay: true, endMinute: 0 })).toMatchObject({ startMinute: 0, endMinute: 1440 });
    });
    it("opis podglądu", () => {
        const d = buildBlockDates({ ...base, mode: "WEEKLY", weekdays: [1, 3] });
        expect("error" in d ? "" : describeBlock(d)).toBe("Co tydzień: Pon, Śr · 12:00–13:00 · bez końca");
    });
});
