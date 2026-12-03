import { describe, it, expect } from "vitest";
import { actionLabelFor, badgeCount, dayBucket, groupByDay, inboxTabOf, relativeTime } from "@/lib/notifications/inbox";

const NOW = new Date("2026-11-30T14:00:00Z");

describe("Skrzynka powiadomień", () => {
    it("zakładki: wizyty (z odwołaniami), Klub VIP, od salonu (oferty i ogłoszenia)", () => {
        expect(inboxTabOf("APPOINTMENT")).toBe("VISITS");
        expect(inboxTabOf("CANCELLATION")).toBe("VISITS");
        expect(inboxTabOf("SUBSCRIPTION")).toBe("VIP");
        expect(inboxTabOf("PROMOTION")).toBe("SALON");
        expect(inboxTabOf("ANNOUNCEMENT")).toBe("SALON");
    });
    it("grupy dni w strefie salonu i czas względny", () => {
        expect(dayBucket(new Date("2026-11-30T06:00:00Z"), NOW)).toBe("TODAY");
        expect(dayBucket(new Date("2026-11-29T23:30:00Z"), NOW)).toBe("TODAY");
        expect(dayBucket(new Date("2026-11-29T10:00:00Z"), NOW)).toBe("YESTERDAY");
        expect(dayBucket(new Date("2026-11-26T10:00:00Z"), NOW)).toBe("WEEK");
        expect(dayBucket(new Date("2026-11-01T10:00:00Z"), NOW)).toBe("OLDER");
        expect(relativeTime(new Date(NOW.getTime() - 30_000), NOW)).toBe("przed chwilą");
        expect(relativeTime(new Date(NOW.getTime() - 25 * 60_000), NOW)).toBe("25 min temu");
        expect(relativeTime(new Date(NOW.getTime() - 3 * 3_600_000), NOW)).toBe("3 godz. temu");
        expect(relativeTime(new Date("2026-11-29T10:00:00Z"), NOW)).toBe("wczoraj, 11:00");
        const groups = groupByDay(
            [{ createdAt: new Date("2026-11-30T10:00:00Z") }, { createdAt: new Date("2026-11-01T10:00:00Z") }, { createdAt: new Date("2026-11-30T09:00:00Z") }],
            NOW
        );
        expect(groups.map((g) => [g.bucket, g.items.length])).toEqual([["TODAY", 2], ["OLDER", 1]]);
    });
    it("akcja w treści i licznik w kropce dzwonka", () => {
        expect(actionLabelFor("APPOINTMENT", "/profile/appointments")).toBe("Moje wizyty");
        expect(actionLabelFor("ANNOUNCEMENT", "/wizyta/abc")).toBe("Wybierz termin lub zwrot");
        expect(actionLabelFor("ANNOUNCEMENT", "/profile/notifications?tab=zgloszenia&id=1")).toBe("Otwórz zgłoszenie");
        expect(badgeCount(0)).toBeNull();
        expect(badgeCount(3)).toBe("3");
        expect(badgeCount(12)).toBe("9+");
    });
});
