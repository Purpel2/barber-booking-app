import type { DayAvailability } from "@/lib/booking/availability";

export type SlotState = "free" | "busy" | "short" | "past";

export interface SlotTile {
    time: string;
    state: SlotState;
}

/** Stan każdej godziny w siatce rezerwacji: wolna, zajęta, minęła albo za krótka na wizytę. */
export function slotTiles(day: Pick<DayAvailability, "slots" | "pastSlots" | "slotsUnavailableByDuration" | "slotsUnavailableByReservation">): SlotTile[] {
    const past = new Set(day.pastSlots);
    const short = new Set(day.slotsUnavailableByDuration);
    const busy = new Set(day.slotsUnavailableByReservation);
    return day.slots.map((time) => ({
        time,
        state: past.has(time) ? "past" : busy.has(time) ? "busy" : short.has(time) ? "short" : "free",
    }));
}

export const SLOT_STATE_LABEL: Record<SlotState, string> = {
    free: "wolna",
    busy: "zajęta",
    short: "za mało czasu na wybrane usługi",
    past: "minęła",
};
