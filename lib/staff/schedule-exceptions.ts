import { addDaysToDayKey } from "@/lib/admin/warsaw-range";

export type ScheduleExceptionType = "ABSENCE" | "HOURS" | "BREAK";

/** Kolejne klucze dni od `startDate` do `endDate` włącznie. */
export function enumerateDayKeys(startDate: string, endDate: string): string[] {
    const days: string[] = [];
    for (let d = startDate; d <= endDate && days.length < 400; d = addDaysToDayKey(d, 1)) days.push(d);
    return days;
}

/**
 * Wizyty kolidujące z wyjątkiem:
 * - ABSENCE: każda wizyta w zakresie dni,
 * - HOURS: wizyta wychodząca poza nowe godziny [startMinute, endMinute),
 * - BREAK: wizyta nachodząca na przerwę [startMinute, endMinute).
 */
export function findExceptionCollisions<T extends { id: string; dayKey: string; startMinute: number; endMinute: number }>(
    exception: { type: ScheduleExceptionType; startDate: string; endDate: string; startMinute?: number; endMinute?: number },
    reservations: T[]
): T[] {
    return reservations.filter((r) => {
        if (r.dayKey < exception.startDate || r.dayKey > exception.endDate) return false;
        if (exception.type === "ABSENCE") return true;
        const from = exception.startMinute ?? 0;
        const to = exception.endMinute ?? 1440;
        if (exception.type === "HOURS") return r.startMinute < from || r.endMinute > to;
        return r.startMinute < to && r.endMinute > from;
    });
}
