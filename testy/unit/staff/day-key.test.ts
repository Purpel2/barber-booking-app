import { describe, it, expect } from "vitest";
import { addDaysKey, isoWeekday, mondayOf, minuteToHHMM } from "@/app/staff/_lib/day-key";

describe("stanowisko: klucze dni (Warszawa)", () => {
    it("dodawanie dni przez granice miesiąca, roku i zmianę czasu", () => {
        expect(addDaysKey("2026-10-31", 1)).toBe("2026-11-01");
        expect(addDaysKey("2026-12-31", 1)).toBe("2027-01-01");
        expect(addDaysKey("2026-10-25", -1)).toBe("2026-10-24");
        expect(addDaysKey("2026-03-01", -1)).toBe("2026-02-28");
    });
    it("poniedziałek tygodnia i dzień ISO", () => {
        expect(isoWeekday("2026-11-22")).toBe(7);
        expect(mondayOf("2026-11-22")).toBe("2026-11-16");
        expect(mondayOf("2026-11-16")).toBe("2026-11-16");
    });
    it("format godzin", () => {
        expect(minuteToHHMM(605)).toBe("10:05");
    });
});
