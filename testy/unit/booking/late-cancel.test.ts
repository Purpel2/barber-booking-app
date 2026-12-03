import { describe, it, expect } from "vitest";
import { decideLateCancel, isLateCancellation, lateCancelNotice } from "@/lib/reservations/late-cancel";

describe("Odwołanie po terminie bezpłatnego odwołania", () => {
    const start = new Date("2026-12-01T12:00:00Z");
    it("granica okna bezpłatnego odwołania (1 h)", () => {
        expect(isLateCancellation(start, new Date("2026-12-01T10:59:00Z"), 1)).toBe(false);
        expect(isLateCancellation(start, new Date("2026-12-01T11:00:00Z"), 1)).toBe(false);
        expect(isLateCancellation(start, new Date("2026-12-01T11:01:00Z"), 1)).toBe(true);
    });
    it("pierwsze wybaczone, kolejne = ostrzeżenie, bypass bez ostrzeżenia, w terminie bez skutków", () => {
        expect(decideLateCancel({ late: false, priorLateCancels: 5, bypass: false })).toBe("ON_TIME");
        expect(decideLateCancel({ late: true, priorLateCancels: 0, bypass: false })).toBe("FORGIVEN");
        expect(decideLateCancel({ late: true, priorLateCancels: 1, bypass: false })).toBe("STRIKE");
        expect(decideLateCancel({ late: true, priorLateCancels: 3, bypass: true })).toBe("BYPASSED");
        expect(decideLateCancel({ late: true, priorLateCancels: 0, bypass: true })).toBe("FORGIVEN");
    });
    it("komunikaty dla okna potwierdzenia", () => {
        expect(lateCancelNotice("FORGIVEN", 1, 3)).toMatch(/Pierwszy raz bez konsekwencji/);
        expect(lateCancelNotice("STRIKE", 1, 3)).toMatch(/ostrzeżenie/);
        expect(lateCancelNotice("ON_TIME", 1, 3)).toBeNull();
    });
});
