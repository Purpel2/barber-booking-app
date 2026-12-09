import { parseWarsawTimeToUTC } from "@/lib/calendar";

/**
 * Granice dni/tygodni/miesięcy liczone w strefie Europe/Warsaw – niezależnie od strefy serwera
 * (na Vercelu proces działa w UTC, więc `startOfDay` z date-fns przesuwał "dziś" o 1–2 h).
 */

/** Dodaje `days` do klucza dnia "YYYY-MM-DD" (arytmetyka kalendarzowa, bez wpływu DST). */
export function addDaysToDayKey(dayKey: string, days: number): string {
    const d = new Date(`${dayKey}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

/** Dzień tygodnia ISO (1 = poniedziałek … 7 = niedziela) dla klucza dnia. */
export function isoDayOfWeek(dayKey: string): number {
    const js = new Date(`${dayKey}T12:00:00Z`).getUTCDay();
    return js === 0 ? 7 : js;
}

/** Pierwszy dzień miesiąca przesuniętego o `monthOffset` względem miesiąca z `dayKey`. */
export function monthStartDayKey(dayKey: string, monthOffset = 0): string {
    const [y, m] = dayKey.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + monthOffset, 1, 12));
    return d.toISOString().slice(0, 10);
}

/** Początek dnia (00:00 Warszawa) jako instant UTC. */
export function warsawDayStart(dayKey: string): Date {
    return parseWarsawTimeToUTC(dayKey, "00:00");
}

/** Przedział [start, end) dnia w Warszawie. */
export function warsawDayBounds(dayKey: string): { start: Date; end: Date } {
    return { start: warsawDayStart(dayKey), end: warsawDayStart(addDaysToDayKey(dayKey, 1)) };
}

/** Przedział [start, end) od dnia `fromKey` włącznie do dnia `toKey` włącznie. */
export function warsawRangeBounds(fromKey: string, toKey: string): { start: Date; end: Date } {
    return { start: warsawDayStart(fromKey), end: warsawDayStart(addDaysToDayKey(toKey, 1)) };
}

/** Poniedziałek tygodnia, w którym leży `dayKey`. */
export function weekStartDayKey(dayKey: string): string {
    return addDaysToDayKey(dayKey, -(isoDayOfWeek(dayKey) - 1));
}

const hourFormatter = new Intl.DateTimeFormat("pl-PL", {
    timeZone: "Europe/Warsaw",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
});

/** "HH:mm" w strefie Warszawy. */
export function formatWarsawTime(date: Date): string {
    return hourFormatter.format(date);
}
