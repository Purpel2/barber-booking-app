import { describe, it, expect } from "vitest";
import { parseWarsawTimeToUTC } from "@/lib/calendar";

describe("parseWarsawTimeToUTC", () => {
    it("zima (UTC+1): początek, środek i koniec dnia", () => {
        expect(parseWarsawTimeToUTC("2026-12-10", "00:00").toISOString()).toBe("2026-12-09T23:00:00.000Z");
        expect(parseWarsawTimeToUTC("2026-12-10", "12:30").toISOString()).toBe("2026-12-10T11:30:00.000Z");
        expect(parseWarsawTimeToUTC("2026-12-10", "23:59").toISOString()).toBe("2026-12-10T22:59:00.000Z");
    });

    it("lato (UTC+2): godziny po 22:00 zostają w tym samym dniu", () => {
        expect(parseWarsawTimeToUTC("2026-07-10", "00:00").toISOString()).toBe("2026-07-09T22:00:00.000Z");
        expect(parseWarsawTimeToUTC("2026-07-10", "22:15").toISOString()).toBe("2026-07-10T20:15:00.000Z");
        expect(parseWarsawTimeToUTC("2026-07-10", "23:59").toISOString()).toBe("2026-07-10T21:59:00.000Z");
    });
});
