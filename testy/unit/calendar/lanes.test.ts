import { describe, it, expect } from "vitest";
import { layoutLanes } from "@/lib/calendar/lanes";

describe("Tory nakładających się wizyt", () => {
    it("brak nakładania = jeden tor na wizytę", () => {
        const { slots } = layoutLanes([
            { id: "a", startMinute: 540, endMinute: 600 },
            { id: "b", startMinute: 600, endMinute: 660 },
        ]);
        expect(slots.get("a")).toEqual({ lane: 0, laneCount: 1, hidden: false });
        expect(slots.get("b")).toEqual({ lane: 0, laneCount: 1, hidden: false });
    });
    it("dwie równoległe wizyty dzielą szerokość", () => {
        const { slots } = layoutLanes([
            { id: "a", startMinute: 540, endMinute: 600 },
            { id: "b", startMinute: 570, endMinute: 630 },
        ]);
        expect(slots.get("a")).toMatchObject({ lane: 0, laneCount: 2 });
        expect(slots.get("b")).toMatchObject({ lane: 1, laneCount: 2 });
    });
    it("łańcuch: zwolniony tor jest używany ponownie, klaster liczy maks. równoległość", () => {
        const { slots, clusters } = layoutLanes([
            { id: "a", startMinute: 540, endMinute: 600 },
            { id: "b", startMinute: 570, endMinute: 660 },
            { id: "c", startMinute: 600, endMinute: 700 },
        ]);
        expect(slots.get("c")).toMatchObject({ lane: 0, laneCount: 2 });
        expect(clusters).toHaveLength(1);
    });
    it("powyżej 3 torów: ukryte wizyty trafiają do „+N”", () => {
        const items = ["a", "b", "c", "d", "e"].map((id) => ({ id, startMinute: 600, endMinute: 660 }));
        const { slots, clusters } = layoutLanes(items, 3);
        expect([...slots.values()].filter((s) => s.hidden)).toHaveLength(2);
        expect(slots.get("a")!.laneCount).toBe(3);
        expect(clusters[0].hiddenIds).toHaveLength(2);
    });
});
