import { describe, it, expect } from "vitest";
import { buildOccupancyHeatmap } from "@/lib/admin/occupancy-heatmap";

describe("Mapa obłożenia dzień × godzina", () => {
    it("procent zajętości komórki i komórki zamknięte", () => {
        const opening = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ dayOfWeek: d, isOpen: d <= 5, openMinute: 540, closeMinute: 1200 }));
        const { hours, cells } = buildOccupancyHeatmap({
            visits: [{ dayOfWeek: 1, startMinute: 600, endMinute: 660 }, { dayOfWeek: 1, startMinute: 630, endMinute: 690 }],
            opening,
            barberCount: 2,
            weeks: 1,
        });
        expect(hours[0]).toBe(9);
        expect(hours.at(-1)).toBe(19);
        expect(cells.find((c) => c.dayOfWeek === 1 && c.hour === 10)!.percent).toBe(75);
        expect(cells.find((c) => c.dayOfWeek === 6 && c.hour === 10)!.percent).toBe(-1);
    });
});
