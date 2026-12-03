import { describe, it, expect } from "vitest";
import { findFreeWindow, pickAnyBarber, walkInStartMinute } from "@/lib/admin/fast-walkin";

describe("Okno wolnego czasu dla walk-inu", () => {
    const slots = (from: number, to: number, busy: number[] = []) =>
        Array.from({ length: (to - from) / 15 }, (_, i) => ({ minute: from + i * 15, canFit: !busy.includes(from + i * 15) }));
    it("wolny teraz: okno od teraz do najbliższej zajętości", () => {
        const w = findFreeWindow(slots(540, 1200, [870]), 847);
        expect(w).toMatchObject({ isNow: true, startMinute: 847, gapMinutes: 23 });
        expect(walkInStartMinute(w!, 847)).toBe(845);
    });
    it("zajęty teraz: najbliższe okno później", () => {
        const w = findFreeWindow(slots(540, 1200, [840, 855]), 847);
        expect(w).toMatchObject({ isNow: false, startMinute: 870 });
        expect(walkInStartMinute(w!, 847)).toBe(870);
    });
    it("brak okna do końca dnia", () => {
        expect(findFreeWindow(slots(540, 600), 700)).toBeNull();
    });
    it("„Ktokolwiek”: wolny teraz z najdłuższym oknem, inaczej najwcześniejszy", () => {
        const rows = [
            { id: "a", window: { isNow: true, startMinute: 600, gapMinutes: 30 } },
            { id: "b", window: { isNow: true, startMinute: 600, gapMinutes: 90 } },
            { id: "c", window: { isNow: false, startMinute: 610, gapMinutes: 200 } },
        ];
        expect(pickAnyBarber(rows)?.id).toBe("b");
        expect(pickAnyBarber([rows[2], { id: "d", window: { isNow: false, startMinute: 605, gapMinutes: 30 } }])?.id).toBe("d");
        expect(pickAnyBarber([{ id: "e", window: null }])).toBeNull();
    });
});
