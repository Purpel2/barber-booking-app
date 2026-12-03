import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { mergeAnyBarberDays, type DayAvailability } from "@/lib/booking/availability";

describe("„Dowolny barber”: suma wolnych godzin", () => {
    const day = (slots: string[], unavailable: string[], byRes: string[] = unavailable): DayAvailability => ({
        success: true, isWorking: true, reason: null, slots, unavailableSlots: unavailable, pastSlots: [], allPassedForToday: false,
        slotsUnavailableByDuration: unavailable.filter((u) => !byRes.includes(u)), slotsUnavailableByReservation: byRes,
    });

    it("godzina wolna u któregokolwiek barbera jest wolna", () => {
        const merged = mergeAnyBarberDays([day(["10:00", "10:15", "10:30"], ["10:00", "10:15"]), day(["10:15", "10:30", "10:45"], ["10:30"])]);
        expect(merged.slots).toEqual(["10:00", "10:15", "10:30", "10:45"]);
        expect(merged.unavailableSlots).toEqual(["10:00"]);
    });

    it("nikt nie pracuje → dzień niedostępny z powodem", () => {
        const off: DayAvailability = { ...day([], []), isWorking: false, reason: "Urlop" };
        expect(mergeAnyBarberDays([off])).toMatchObject({ isWorking: false, reason: "Urlop" });
    });
});
