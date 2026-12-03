import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { isOpenAt, mapsLinks, summarizeOpeningHours } from "@/lib/settings/opening-hours-format";

describe("Godziny otwarcia i mapa z ustawień", () => {
    const hours = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ dayOfWeek: d, isOpen: d <= 6, openMinute: d === 6 ? 480 : 540, closeMinute: d === 6 ? 960 : 1200 }));

    it("łączy dni o tych samych godzinach", () => {
        expect(summarizeOpeningHours(hours)).toEqual([
            { days: "Pon – Pt", hours: "09:00 – 20:00" },
            { days: "Sob", hours: "08:00 – 16:00" },
            { days: "Nd", hours: null },
        ]);
    });

    it("otwarte teraz liczone w czasie Warszawy", () => {
        expect(isOpenAt(hours, new Date("2030-01-07T08:30:00Z"))).toBe(true);
        expect(isOpenAt(hours, new Date("2030-01-13T10:00:00Z"))).toBe(false);
    });

    it("link do mapy: zapisany URL Google albo wyszukiwanie po adresie; nie-Google odrzucony", () => {
        expect(mapsLinks("al. Grunwaldzka 238A, Gdańsk", "https://maps.app.goo.gl/abc").openUrl).toBe("https://maps.app.goo.gl/abc");
        expect(mapsLinks("al. Grunwaldzka 238A, Gdańsk", "https://evil.example/maps").openUrl).toContain("google.com/maps/search");
        expect(mapsLinks("Rynek 1", null).embedUrl).toBe("https://maps.google.com/maps?q=Rynek%201&z=16&output=embed");
    });
});
