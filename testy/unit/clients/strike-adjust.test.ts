import { describe, it, expect } from "vitest";
import { planStrikeAdjustment } from "@/lib/reservations/strike-adjust";

describe("Korekta ostrzeżeń: plan zmiany", () => {
    it("dodanie do limitu blokuje, usunięcie poniżej limitu odblokowuje (gdy autoUnblock)", () => {
        expect(planStrikeAdjustment({ op: "ADD", count: 2, isBlocked: false, maxStrikes: 3, autoUnblock: true })).toMatchObject({ count: 3, isBlocked: true, willBlock: true });
        expect(planStrikeAdjustment({ op: "REMOVE", count: 3, isBlocked: true, maxStrikes: 3, autoUnblock: true })).toMatchObject({ count: 2, isBlocked: false, willUnblock: true });
        expect(planStrikeAdjustment({ op: "REMOVE", count: 3, isBlocked: true, maxStrikes: 3, autoUnblock: false })).toMatchObject({ count: 2, isBlocked: true });
        expect(planStrikeAdjustment({ op: "CLEAR", count: 2, isBlocked: false, maxStrikes: 3, autoUnblock: true })).toMatchObject({ count: 0, isBlocked: false });
        expect(planStrikeAdjustment({ op: "REMOVE", count: 0, isBlocked: false, maxStrikes: 3, autoUnblock: true }).count).toBe(0);
    });
});
