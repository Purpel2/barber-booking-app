/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
    db: { barber: { findMany: vi.fn() } } as any,
    range: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: null }, error: null }) } }) }));
vi.mock("@/lib/stripe", () => ({ stripe: {} }));
vi.mock("@/lib/booking/range-availability", () => ({ getRangeAvailability: h.range }));

import { getMonthCalendarData } from "@/app/(site)/reservations/actions";

const day = (slots: number, taken: number) => ({
    success: true,
    isWorking: true,
    reason: null,
    slots: Array.from({ length: slots }, (_, i) => `t${i}`),
    unavailableSlots: Array.from({ length: taken }, (_, i) => `t${i}`),
    pastSlots: [],
    allPassedForToday: false,
    slotsUnavailableByDuration: [],
    slotsUnavailableByReservation: [],
});
const closed = { ...day(0, 0), isWorking: false, reason: "Salon zamknięty" };

beforeEach(() => vi.clearAllMocks());

describe("Kalendarz miesiąca w kreatorze rezerwacji", () => {
    it("dzień zamknięty w godzinach salonu jest niedostępny, a pracujący ma procent zajętości", async () => {
        h.range.mockResolvedValue(new Map([["bA", new Map<string, any>([["2030-03-01", day(20, 5)], ["2030-03-02", closed]])]]));

        const res = await getMonthCalendarData("bA", 2030, 3);

        expect(h.range).toHaveBeenCalledWith(expect.objectContaining({ barberIds: ["bA"], durationFor: expect.any(Function) }));
        expect(h.range.mock.calls[0][0].dateKeys).toHaveLength(31);
        expect(res["2030-03-01"]).toBe(25);
        expect(res["2030-03-02"]).toBeNull();
        expect(res["2030-03-15"]).toBeNull();
    });

    it("„Dowolny barber”: najmniej zajęty z pracujących, dzień bez pracujących niedostępny", async () => {
        h.db.barber.findMany.mockResolvedValue([{ id: "bA" }, { id: "bB" }]);
        h.range.mockResolvedValue(
            new Map([
                ["bA", new Map<string, any>([["2030-03-01", day(20, 10)], ["2030-03-02", closed]])],
                ["bB", new Map<string, any>([["2030-03-01", day(20, 4)], ["2030-03-02", closed]])],
            ])
        );

        const res = await getMonthCalendarData("any", 2030, 3);

        expect(h.range.mock.calls[0][0].barberIds).toEqual(["bA", "bB"]);
        expect(res["2030-03-01"]).toBe(20);
        expect(res["2030-03-02"]).toBeNull();
    });
});
