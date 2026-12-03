import type { DayAvailability } from "@/lib/booking/availability";

export interface RebookDayOption {
    date: string;
    weekday: number;
    availableTimes: string[];
    suggestedTime: string | null;
    unavailableReason?: string;
}

export interface RebookWeek {
    weeks: number;
    defaultDate: string | null;
    days: RebookDayOption[];
}

export const REBOOK_WEEKS = [3, 4, 5] as const;

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Dzień przesunięty o podaną liczbę dni (YYYY-MM-DD). */
export function addDaysKey(dayKey: string, days: number): string {
    const [y, m, d] = dayKey.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10);
}

/** Dzień tygodnia ISO (1 = pon … 7 = nd). */
export function isoWeekdayOf(dayKey: string): number {
    const [y, m, d] = dayKey.split("-").map(Number);
    const js = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
    return js === 0 ? 7 : js;
}

/** Dni tygodnia (pon–nd), do którego należy `baseDay + weeks·7`. */
export function rebookWeekDays(baseDay: string, weeks: number): string[] {
    const target = addDaysKey(baseDay, weeks * 7);
    const monday = addDaysKey(target, 1 - isoWeekdayOf(target));
    return Array.from({ length: 7 }, (_, i) => addDaysKey(monday, i));
}

/** Godzina najbliższa preferowanej (przy remisie — wcześniejsza). */
export function nearestTime(times: string[], preferredMinute: number): string | null {
    let best: string | null = null;
    for (const t of times) {
        if (best === null || Math.abs(toMin(t) - preferredMinute) < Math.abs(toMin(best) - preferredMinute)) best = t;
    }
    return best;
}

/** Do `limit` godzin najbliższych preferowanej, chronologicznie. */
export function nearestTimes(times: string[], preferredMinute: number, limit = 8): string[] {
    return [...times]
        .sort((a, b) => Math.abs(toMin(a) - preferredMinute) - Math.abs(toMin(b) - preferredMinute) || toMin(a) - toMin(b))
        .slice(0, limit)
        .sort((a, b) => toMin(a) - toMin(b));
}

/** Tygodnie propozycji kolejnej wizyty: dla każdego dni pon–nd z wolnymi godzinami i domyślnie wybranym dniem. */
export function buildRebookWeeks(input: {
    baseDay: string;
    preferredMinute: number;
    weeks: readonly number[];
    dayAvailability: (date: string) => DayAvailability | undefined;
}): RebookWeek[] {
    const baseWeekday = isoWeekdayOf(input.baseDay);
    return input.weeks.map((weeks) => {
        const days: RebookDayOption[] = rebookWeekDays(input.baseDay, weeks).map((date) => {
            const av = input.dayAvailability(date);
            const taken = new Set(av?.unavailableSlots ?? []);
            const availableTimes = av?.isWorking ? av.slots.filter((t) => !taken.has(t)) : [];
            return {
                date,
                weekday: isoWeekdayOf(date),
                availableTimes,
                suggestedTime: nearestTime(availableTimes, input.preferredMinute),
                unavailableReason: availableTimes.length > 0 ? undefined : av && !av.isWorking ? av.reason ?? "Barber nie pracuje" : "Brak wolnych terminów",
            };
        });
        const same = days.find((d) => d.weekday === baseWeekday && d.availableTimes.length > 0);
        const nearest = [...days]
            .filter((d) => d.availableTimes.length > 0)
            .sort((a, b) => Math.abs(a.weekday - baseWeekday) - Math.abs(b.weekday - baseWeekday) || a.weekday - b.weekday)[0];
        return { weeks, defaultDate: (same ?? nearest)?.date ?? null, days };
    });
}
