import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { computeRetention, suggestedRebookDate } from "@/lib/clients/retention";

const DAY = 86_400_000;
const now = new Date("2026-11-22T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * DAY);

describe("Retencja klienta", () => {
    it("mediana odstępów i flaga 'do ponownego umówienia' po przekroczeniu rytmu", () => {
        const r = computeRetention([daysAgo(80), daysAgo(59), daysAgo(38), daysAgo(25)], [], now);
        expect(r.usualGapDays).toBe(21);
        expect(r.daysSinceLastVisit).toBe(25);
        expect(r.rebookAfterDays).toBe(21);
        expect(r.isDueForRebook).toBe(true);
    });

    it("przyszła wizyta wyłącza flagę", () => {
        const r = computeRetention([daysAgo(60), daysAgo(40)], [new Date(now.getTime() + 3 * DAY)], now);
        expect(r.isDueForRebook).toBe(false);
        expect(r.nextVisitAt).toBe(new Date(now.getTime() + 3 * DAY).toISOString());
    });

    it("bez historii odstępów: próg 28 dni; minimalny odstęp 14 dni", () => {
        expect(computeRetention([daysAgo(27)], [], now).isDueForRebook).toBe(false);
        expect(computeRetention([daysAgo(29)], [], now).isDueForRebook).toBe(true);
        const weekly = computeRetention([daysAgo(28), daysAgo(21), daysAgo(14), daysAgo(7)], [], now);
        expect(weekly.rebookAfterDays).toBe(14);
        expect(weekly.isDueForRebook).toBe(false);
    });

    it("brak wizyt = brak flagi; wizyty tego samego dnia nie tworzą rytmu", () => {
        expect(computeRetention([], [], now).isDueForRebook).toBe(false);
        expect(computeRetention([daysAgo(40), new Date(daysAgo(40).getTime() + 3600_000)], [], now).usualGapDays).toBeNull();
    });

    it("sugerowana data nie wcześniej niż jutro", () => {
        expect(suggestedRebookDate(daysAgo(60), 28, now).getTime()).toBe(now.getTime() + DAY);
        expect(suggestedRebookDate(daysAgo(10), 28, now).getTime()).toBe(daysAgo(10).getTime() + 28 * DAY);
    });
});
