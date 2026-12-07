import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { entryMatchesSlot, matchesTimeRange, offerBookingPath, offerOverlaps } from "@/lib/waitlist-rules";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const src = (p: string) => readFileSync(ROOT + p, "utf8");
const entry = (over: Partial<{ status: string; targetDate: string | null; barberId: string; timeRange: string }> = {}) => ({
    status: "WAITING",
    targetDate: "2026-12-10",
    barberId: "b1",
    timeRange: "ALL_DAY",
    ...over,
});
const slot = { date: "2026-12-10", barberId: "b1", startMinute: 10 * 60 };

describe("dopasowanie wpisu do zwolnionego terminu", () => {
    it("pora dnia: rano < 12:00, po południu od 12:00", () => {
        expect(matchesTimeRange("MORNING", 11 * 60 + 30)).toBe(true);
        expect(matchesTimeRange("MORNING", 12 * 60)).toBe(false);
        expect(matchesTimeRange("AFTERNOON", 12 * 60)).toBe(true);
        expect(matchesTimeRange("ALL_DAY", 8 * 60)).toBe(true);
    });
    it("ten dzień, ten barber albo „dowolny”, tylko WAITING", () => {
        expect(entryMatchesSlot(entry(), slot)).toBe(true);
        expect(entryMatchesSlot(entry({ barberId: "any" }), slot)).toBe(true);
        expect(entryMatchesSlot(entry({ barberId: "b2" }), slot)).toBe(false);
        expect(entryMatchesSlot(entry({ targetDate: "2026-12-11" }), slot)).toBe(false);
        expect(entryMatchesSlot(entry({ status: "OFFERED" }), slot)).toBe(false);
        expect(entryMatchesSlot(entry({ timeRange: "AFTERNOON" }), slot)).toBe(false);
    });
});

describe("link oferty i „termin zajęty”", () => {
    it("link wypełnia barbera, dzień, godzinę, usługi i id wpisu", () => {
        const path = offerBookingPath("w1", { barberId: "b1", date: "2026-12-10", time: "10:00" }, ["s1", "s2"]);
        const q = new URLSearchParams(path.split("?")[1]);
        expect(path.startsWith("/reservations?")).toBe(true);
        expect(q.get("barber")).toBe("b1");
        expect(q.get("date")).toBe("2026-12-10");
        expect(q.get("time")).toBe("10:00");
        expect(q.get("waitlist")).toBe("w1");
        expect(q.get("serviceIds")).toBe("s1,s2");
    });
    it("nakładanie: przedział oferty vs zarezerwowana wizyta, inny barber nie koliduje", () => {
        const booked = { barberId: "b1", start: new Date("2026-12-10T09:30:00Z"), end: new Date("2026-12-10T10:00:00Z") };
        expect(offerOverlaps({ barberId: "b1", startTimeIso: "2026-12-10T09:00:00Z", endTimeIso: "2026-12-10T09:45:00Z" }, booked)).toBe(true);
        expect(offerOverlaps({ barberId: "b1", startTimeIso: "2026-12-10T09:00:00Z", endTimeIso: "2026-12-10T09:30:00Z" }, booked)).toBe(false);
        expect(offerOverlaps({ barberId: "b2", startTimeIso: "2026-12-10T09:30:00Z", endTimeIso: "2026-12-10T10:00:00Z" }, booked)).toBe(false);
        expect(offerOverlaps({ startTimeIso: "2026-12-10T09:40:00Z" }, booked)).toBe(true);
    });
});

describe("kontrakty źródeł", () => {
    it("oferta trafia do wszystkich pasujących (bez break), e-mail + powiadomienie, bez blokady", () => {
        const s = src("lib/waitlist.ts");
        const fn = s.slice(s.indexOf("export async function notifyWaitlistOnSlotFreed"), s.indexOf("export async function settleWaitlistAfterBooking"));
        expect(fn).not.toMatch(/\bbreak;/);
        expect(fn).toContain("sendEmail");
        expect(fn).toContain("prisma.notification");
        expect(fn).toContain('status: "WAITING"');
    });
    it("rezerwacja zamyka wpis i zwalnia cudze oferty na ten slot", () => {
        const s = src("app/(site)/reservations/actions.ts");
        expect(s).toContain("settleWaitlistAfterBooking");
        expect(s).not.toContain("acceptWaitlistOfferAction");
        expect(s).toContain("Już czekasz w kolejce");
    });
    it("oferty przy każdym zwolnieniu: odwołanie, przełożenie (klient, salon, link), wygasła płatność", () => {
        expect(src("app/(site)/profile/actions.ts")).toContain("offerFreedReservationSlot");
        expect(src("app/admin/calendar/reschedule-actions.ts")).toContain("offerFreedReservationSlot");
        expect(src("app/(site)/wizyta/actions.ts")).toContain("offerFreedReservationSlot");
        expect(src("lib/finance/online-payment.ts")).toContain("offerFreedReservationSlot");
        expect(src("app/admin/calendar/actions.ts")).toContain("settleWaitlistAfterBooking");
    });
    it("formularz rezerwacji czyta dzień, godzinę i wpis kolejki z linku", () => {
        const s = src("app/(site)/reservations/BookingClient.tsx");
        expect(s).toContain('searchParams.get("waitlist")');
        expect(s).toContain('searchParams.get("time")');
        expect(s).toContain("waitlistEntryId,");
    });
    it("baner w profilu: link do rezerwacji, bez „24h”", () => {
        const s = src("app/(site)/profile/_components/WaitlistBanner.tsx");
        expect(s).toContain("Zarezerwuj ten termin");
        expect(s).toContain("skipWaitlistOfferAction");
        expect(s).not.toMatch(/24\s?h/);
    });
});
