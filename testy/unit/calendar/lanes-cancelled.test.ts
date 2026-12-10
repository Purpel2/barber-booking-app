import { describe, it, expect } from "vitest";
import { layoutLanesWithCancelled } from "@/lib/calendar/lanes";

describe("Kalendarz: odwołane wizyty nie zajmują torów", () => {
    it("odwołana bez aktywnej w tym czasie: wąski pasek po prawej, aktywna obok ma pełną szerokość", () => {
        const { slots } = layoutLanesWithCancelled([
            { id: "c", startMinute: 600, endMinute: 660, cancelled: true },
            { id: "a", startMinute: 540, endMinute: 600, cancelled: false },
        ]);
        expect(slots.get("c")).toEqual({ lane: 2, laneCount: 3, hidden: false });
        expect(slots.get("a")).toEqual({ lane: 0, laneCount: 1, hidden: false });
    });

    it("odwołana nachodząca na aktywną jest ukryta i nie dzieli aktywnej na tory", () => {
        const { slots, clusters } = layoutLanesWithCancelled([
            { id: "a", startMinute: 600, endMinute: 660, cancelled: false },
            { id: "c", startMinute: 600, endMinute: 660, cancelled: true },
        ]);
        expect(slots.get("a")).toEqual({ lane: 0, laneCount: 1, hidden: false });
        expect(slots.get("c")?.hidden).toBe(true);
        expect(clusters.every((cl) => cl.hiddenIds.length === 0)).toBe(true);
    });
});
