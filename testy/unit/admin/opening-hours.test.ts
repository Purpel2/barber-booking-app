import { describe, it, expect } from "vitest";
import { clampToOpening, isoDayOfWeekFromKey, normalizeOpeningHours, validateOpeningHours, DEFAULT_OPENING_HOURS } from "@/lib/settings/opening-hours-shared";

describe("Godziny otwarcia", () => {
    it("przycina grafik; zamknięty dzień = brak pracy", () => {
        const sat = { dayOfWeek: 6, isOpen: true, openMinute: 480, closeMinute: 960 };
        expect(clampToOpening({ startMinute: 420, endMinute: 1080 }, sat)).toEqual({ startMinute: 480, endMinute: 960 });
        expect(clampToOpening({ startMinute: 600, endMinute: 700 }, { ...sat, isOpen: false })).toBeNull();
        expect(clampToOpening({ startMinute: 1000, endMinute: 1100 }, sat)).toBeNull();
    });
    it("walidacja i dzień tygodnia", () => {
        expect(validateOpeningHours(DEFAULT_OPENING_HOURS)).toBeNull();
        expect(validateOpeningHours(DEFAULT_OPENING_HOURS.map((h) => ({ ...h, isOpen: false })))).toMatch(/co najmniej jeden/);
        expect(validateOpeningHours(normalizeOpeningHours([{ dayOfWeek: 1, isOpen: true, openMinute: 600, closeMinute: 630 }]))).toMatch(/Poniedziałek/);
        expect(isoDayOfWeekFromKey("2026-11-22")).toBe(7);
    });
});
