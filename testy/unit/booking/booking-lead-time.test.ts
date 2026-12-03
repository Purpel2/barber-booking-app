import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { buildDayGrid } from "@/lib/booking/availability";

describe("Minimalne wyprzedzenie rezerwacji klienta", () => {
    const now = new Date("2026-12-02T09:00:00Z");
    const grid = (leadMinutes: number, dateStr = "2026-12-02") =>
        buildDayGrid({ dateStr, workHours: { startMinute: 9 * 60, endMinute: 18 * 60 }, busy: [], durationNeeded: 30, now, leadMinutes });

    it("bez wyprzedzenia mijają tylko godziny do teraz", () => {
        const g = grid(0);
        expect(g.pastSlots).toContain("10:00");
        expect(g.pastSlots).not.toContain("10:30");
    });
    it("2 godziny wyprzedzenia blokują sloty do 12:00 włącznie", () => {
        const g = grid(120);
        expect(g.pastSlots).toContain("11:30");
        expect(g.pastSlots).toContain("12:00");
        expect(g.pastSlots).not.toContain("12:30");
    });
    it("wyprzedzenie sięgające jutra wygasza cały dzisiejszy dzień", () => {
        const g = grid(20 * 60);
        expect(g.allPassedForToday).toBe(true);
    });
});
