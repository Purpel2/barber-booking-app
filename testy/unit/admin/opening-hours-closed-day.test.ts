import { describe, it, expect } from "vitest";
import { DEFAULT_OPENING_HOURS, normalizeOpeningHours, openingForDay } from "@/lib/settings/opening-hours-shared";
import { summarizeOpeningHours } from "@/lib/settings/opening-hours-format";

describe("Brak wiersza godzin nie otwiera dnia", () => {
    it("skonfigurowany salon: brakujące dni = zamknięte (sobota nie jest „wymyślana”)", () => {
        const rows = [1, 2, 3, 4, 5].map((d) => ({ dayOfWeek: d, isOpen: true, openMinute: 540, closeMinute: 1200 }));
        const hours = normalizeOpeningHours(rows);
        expect(hours.find((h) => h.dayOfWeek === 6)!.isOpen).toBe(false);
        expect(hours.find((h) => h.dayOfWeek === 7)!.isOpen).toBe(false);
        expect(summarizeOpeningHours(hours)).toEqual([
            { days: "Pon – Pt", hours: "09:00 – 20:00" },
            { days: "Sob – Nd", hours: null },
        ]);
        expect(openingForDay(rows, 6).isOpen).toBe(false);
    });
    it("propozycja dla pustej konfiguracji: Pn–Pt otwarte, weekend zamknięty", () => {
        expect(DEFAULT_OPENING_HOURS.filter((h) => h.isOpen).map((h) => h.dayOfWeek)).toEqual([1, 2, 3, 4, 5]);
        expect(normalizeOpeningHours([])).toEqual(DEFAULT_OPENING_HOURS);
    });
});
