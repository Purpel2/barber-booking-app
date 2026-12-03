import type { BarberDailyScheduleResult } from "@/lib/staff/schedules";
import type { BlockedRangesResult } from "@/lib/calendar/blocked-slots";

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/**
 * Ostateczna walidacja terminu rezerwacji online po stronie serwera.
 * Sprawdza: święto lub blokadę salonu, dzień wolny, godziny pracy (z wyjątkami dnia), przerwy,
 * urlopy częściowe i blokady TimeSlotBlock (SALON / BARBER, np. „Przerwa 15 min” z Mojego fotela).
 * @returns Komunikat dla klienta albo null, gdy termin jest dostępny.
 */
export function findBookingConflict(input: {
    startMinute: number;
    endMinute: number;
    schedule: Pick<BarberDailyScheduleResult, "isDayOff" | "dayOffReason" | "workHours" | "breaks" | "partialDayOffRanges">;
    blocked: BlockedRangesResult;
}): string | null {
    const { startMinute, endMinute, schedule, blocked } = input;
    const overlaps = (s: number, e: number) => startMinute < e && endMinute > s;

    if (blocked.isHoliday) return `Salon jest nieczynny w tym dniu${blocked.holidayName ? ` (${blocked.holidayName})` : ""}.`;
    if (schedule.isDayOff || !schedule.workHours) return "Barber nie pracuje w tym dniu. Wybierz inny termin.";
    if (startMinute < schedule.workHours.startMinute || endMinute > schedule.workHours.endMinute) {
        return `Wizyta wykracza poza godziny pracy barbera (${hhmm(schedule.workHours.startMinute)}–${hhmm(schedule.workHours.endMinute)}).`;
    }
    const brk = schedule.breaks.find((b) => b.endMinute > b.startMinute && overlaps(b.startMinute, b.endMinute));
    if (brk) return `Termin koliduje z przerwą barbera (${hhmm(brk.startMinute)}–${hhmm(brk.endMinute)}).`;
    const off = schedule.partialDayOffRanges.find((r) => overlaps(r.startMinute, r.endMinute));
    if (off) return `Barber jest niedostępny w godzinach ${hhmm(off.startMinute)}–${hhmm(off.endMinute)}.`;
    const block = blocked.blockedRanges.find((r) => overlaps(r.startMinute, r.endMinute));
    if (block) return `Ten termin jest zablokowany${block.reason ? `: ${block.reason}` : ""}. Wybierz inną godzinę.`;
    return null;
}
