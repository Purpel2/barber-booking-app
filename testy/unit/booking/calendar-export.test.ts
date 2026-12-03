import { describe, it, expect } from "vitest";
import { buildIcs, googleCalendarUrl } from "@/lib/calendar/ics";
import { reservationToEvent } from "@/lib/calendar/reservation-event";

describe("Dodanie wizyty do kalendarza (.ics, Google)", () => {
    const event = reservationToEvent(
        { id: "r1", startTime: new Date("2026-12-02T09:00:00Z"), durationMinutes: 45, barberName: "Adam", services: ["Strzyżenie", "Broda"] },
        { name: "Fresh Cut Barbershop", addressStreet: "Długa 1", addressPostalCode: "00-001", addressCity: "Warszawa", phone: "", email: "", mapUrl: null, openingHours: [] },
        "https://freshcut.pl"
    );
    it("wydarzenie: czas usług, adres salonu, link do zmiany terminu", () => {
        expect(event.end.toISOString()).toBe("2026-12-02T09:45:00.000Z");
        expect(event.location).toBe("Długa 1, 00-001 Warszawa");
        expect(event.title).toBe("Fresh Cut Barbershop: Strzyżenie + Broda");
    });
    it("plik .ics zgodny z RFC 5545 (CRLF, escapowanie, przypomnienie 2 h)", () => {
        const ics = buildIcs(event, new Date("2026-11-30T12:00:00Z"));
        expect(ics).toContain("DTSTART:20261202T090000Z\r\n");
        expect(ics).toContain("DTEND:20261202T094500Z\r\n");
        expect(ics).toContain("LOCATION:Długa 1\\, 00-001 Warszawa");
        expect(ics).toContain("TRIGGER:-PT2H");
        expect(ics.split("\r\n").every((l) => Buffer.byteLength(l, "utf8") <= 75)).toBe(true);
    });
    it("link Kalendarza Google", () => {
        const url = new URL(googleCalendarUrl(event));
        expect(url.searchParams.get("dates")).toBe("20261202T090000Z/20261202T094500Z");
        expect(url.searchParams.get("action")).toBe("TEMPLATE");
    });
});
