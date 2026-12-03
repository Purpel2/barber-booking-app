import { describe, it, expect } from "vitest";
import { extendedShiftEnd, pickHardEnd, walkInFit, type FreeWindow } from "@/lib/admin/fast-walkin";

describe("Walk-in z nadgodzinami", () => {
    const window: FreeWindow = { startMinute: 1050, gapMinutes: 30, isNow: true };
    const limits = pickHardEnd({ workEndMinute: 1080, closingMinute: 1200, nextVisitMinute: 1140, nextBlockMinute: null });

    it("twarda granica = najwcześniejsza z: kolejna wizyta, blokada, zamknięcie", () => {
        expect(limits).toEqual({ workEndMinute: 1080, hardEndMinute: 1140, hardEndReason: "NEXT_VISIT" });
        expect(pickHardEnd({ workEndMinute: 1080, closingMinute: 1110, nextVisitMinute: null, nextBlockMinute: 1125 }).hardEndReason).toBe("CLOSING");
        expect(pickHardEnd({ workEndMinute: 1080, closingMinute: 1200, nextVisitMinute: 1100, nextBlockMinute: 1100 }).hardEndReason).toBe("NEXT_VISIT");
    });
    it("mieści się / nadgodziny (bez sztywnego limitu minut) / twarda kolizja", () => {
        expect(walkInFit({ startMinute: 1050, blockMinutes: 30, window, limits })).toEqual({ status: "FITS", endMinute: 1080 });
        expect(walkInFit({ startMinute: 1050, blockMinutes: 75, window, limits })).toEqual({ status: "OVERTIME", endMinute: 1125, overtimeMinutes: 45 });
        expect(walkInFit({ startMinute: 1050, blockMinutes: 120, window, limits })).toMatchObject({ status: "BLOCKED", reason: "Koliduje z wizytą o 19:00" });
    });
    it("okno kończące się przed końcem zmiany (kolejna wizyta / przerwa) — nigdy nadgodziny", () => {
        const early: FreeWindow = { startMinute: 600, gapMinutes: 30, isNow: true };
        expect(walkInFit({ startMinute: 600, blockMinutes: 45, window: early, limits })).toMatchObject({ status: "BLOCKED" });
        expect(walkInFit({ startMinute: 600, blockMinutes: 45, window: early, limits: null })).toMatchObject({ status: "BLOCKED", reason: expect.stringContaining("10:30") });
    });
    it("nowy koniec zmiany: do końca wizyty, w górę do 5 min, nie dalej niż granica", () => {
        expect(extendedShiftEnd(1093, 1200)).toBe(1095);
        expect(extendedShiftEnd(1093, 1094)).toBe(1094);
    });
});
