/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi } from "vitest";

const h = vi.hoisted(() => ({
    db: {
        discountCode: { findUnique: vi.fn() },
        discountCodeRedemption: { count: vi.fn() },
    } as any,
}));
vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("server-only", () => ({}));

import { computeTailWindow, tailAsWindow, walkInBarberStatus, walkInFit } from "@/lib/admin/fast-walkin";

describe("Walk-in pod koniec zmiany (zostało < 15 min albo zmiana minęła)", () => {
    const base = { workStartMinute: 480, workEndMinute: 1080, closingMinute: 1200 };

    it("10 min do końca zmiany: start teraz, cała usługa ponad zmianę jako nadgodziny", () => {
        const tail = computeTailWindow({ ...base, earliestMinute: 1070, busy: [] });
        expect(tail).toMatchObject({ startMinute: 1070, inShiftMinutes: 10, limits: { hardEndMinute: 1200, hardEndReason: "CLOSING" } });
        const fit = walkInFit({ startMinute: 1070, blockMinutes: 45, window: tailAsWindow(tail!, 1070), limits: tail!.limits });
        expect(fit).toEqual({ status: "OVERTIME", endMinute: 1115, overtimeMinutes: 35 });
    });
    it("zmiana minęła: start po ostatniej wizycie (w górę do 5 min), granica = kolejna wizyta", () => {
        const tail = computeTailWindow({
            ...base,
            earliestMinute: 1090,
            busy: [
                { startMinute: 1050, endMinute: 1102, kind: "VISIT" },
                { startMinute: 1170, endMinute: 1200, kind: "VISIT" },
            ],
        });
        expect(tail).toMatchObject({ startMinute: 1105, inShiftMinutes: 0, limits: { hardEndMinute: 1170, hardEndReason: "NEXT_VISIT" } });
        expect(walkInFit({ startMinute: 1105, blockMinutes: 60, window: tailAsWindow(tail!, 1090), limits: tail!.limits })).toMatchObject({ status: "OVERTIME", overtimeMinutes: 85 });
        expect(walkInFit({ startMinute: 1105, blockMinutes: 75, window: tailAsWindow(tail!, 1090), limits: tail!.limits })).toMatchObject({ status: "BLOCKED", reason: "Koliduje z wizytą o 19:30" });
    });
    it("brak miejsca nawet po zmianie – barber niedostępny", () => {
        expect(computeTailWindow({ ...base, earliestMinute: 1190, busy: [] })).toBeNull();
    });
    it("etykieta: nadgodziny zamiast znikania z listy", () => {
        const tail = computeTailWindow({ ...base, earliestMinute: 1090, busy: [] })!;
        expect(walkInBarberStatus({ window: tailAsWindow(tail, 1090), reason: null, servicesCount: 3, overtimeOnly: true, shiftEnd: "18:00" })).toEqual({
            label: "Po zmianie · nadgodziny teraz",
            tone: "danger",
            disabled: false,
        });
    });
});
