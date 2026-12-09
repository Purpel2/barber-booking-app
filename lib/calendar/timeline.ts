export interface CalendarTimeline {
    startMinute: number;
    endMinute: number;
}

export const DEFAULT_TIMELINE: CalendarTimeline = { startMinute: 480, endMinute: 1200 };

export const SLOT_MINUTES = 15;

/**
 * Oś siatki kalendarza: od najwcześniejszego startu do najpóźniejszego końca spośród
 * grafików barberów (dni z zakresu), nadpisań dziennych, godzin salonu i faktycznych wizyt.
 * Zaokrąglenie do pełnych godzin – wizyty po 17:00/18:00 nigdy nie wypadają poza siatkę.
 */
export function computeCalendarTimeline(input: {
    workingWindows: { startMinute: number; endMinute: number }[];
    appointmentWindows: { startMinute: number; endMinute: number }[];
}): CalendarTimeline {
    const windows = [...input.workingWindows, ...input.appointmentWindows].filter(
        (w) => Number.isFinite(w.startMinute) && Number.isFinite(w.endMinute) && w.endMinute > w.startMinute
    );
    if (windows.length === 0) return DEFAULT_TIMELINE;

    const start = Math.min(...windows.map((w) => w.startMinute));
    const end = Math.max(...windows.map((w) => w.endMinute));
    const startMinute = Math.max(0, Math.floor(start / 60) * 60);
    const endMinute = Math.min(1440, Math.max(startMinute + 60, Math.ceil(end / 60) * 60));
    return { startMinute, endMinute };
}

/** Godzina HH:mm w minutach od północy albo null dla nieprawidłowej wartości. */
export function timeStringToMinute(value: string | null | undefined): number | null {
    if (!value || !/^\d{1,2}:\d{2}$/.test(value)) return null;
    const [h, m] = value.split(":").map(Number);
    return h * 60 + m;
}

/** Etykiety 15-minutowych wierszy siatki (bez znacznika końca). */
export function buildTimelineSlots(timeline: CalendarTimeline): string[] {
    const slots: string[] = [];
    for (let m = timeline.startMinute; m < timeline.endMinute; m += SLOT_MINUTES) {
        slots.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
    }
    return slots;
}

/** Przesunięcie (px) od początku osi dla minuty dnia. */
export function minuteToOffset(minute: number, timeline: CalendarTimeline, slotHeight: number): number {
    return ((minute - timeline.startMinute) / SLOT_MINUTES) * slotHeight;
}

/** Czy minuta mieści się w osi kalendarza. */
export function isMinuteInTimeline(minute: number, timeline: CalendarTimeline): boolean {
    return minute >= timeline.startMinute && minute <= timeline.endMinute;
}

export const CALENDAR_BASE_AXIS: CalendarTimeline = { startMinute: 420, endMinute: 1200 };

/**
 * Oś siatki kalendarza: zawsze co najmniej 07:00–20:00, poszerzana wyłącznie przez okna, w których salon przyjmuje
 * (godziny otwarcia i grafiki przycięte do nich). Wizyty nie poszerzają osi; wizyty spoza niej trafiają do pasma poza siatką (partitionByAxis).
 */
export function computeCalendarAxis(bookableWindows: { startMinute: number; endMinute: number }[]): CalendarTimeline {
    const windows = bookableWindows.filter(
        (w) => Number.isFinite(w.startMinute) && Number.isFinite(w.endMinute) && w.endMinute > w.startMinute && !(w.startMinute <= 0 && w.endMinute >= 1440)
    );
    const start = Math.min(CALENDAR_BASE_AXIS.startMinute, ...windows.map((w) => w.startMinute));
    const end = Math.max(CALENDAR_BASE_AXIS.endMinute, ...windows.map((w) => w.endMinute));
    return { startMinute: Math.max(0, Math.floor(start / 60) * 60), endMinute: Math.min(1440, Math.ceil(end / 60) * 60) };
}

/**
 * Podział wizyt względem osi: `inside` (start w osi; koniec przycinany przy renderowaniu),
 * `before` (start przed osią), `after` (start na lub po końcu osi).
 */
export function partitionByAxis<T>(items: T[], startMinuteOf: (item: T) => number, axis: CalendarTimeline): { inside: T[]; before: T[]; after: T[] } {
    const out = { inside: [] as T[], before: [] as T[], after: [] as T[] };
    for (const item of items) {
        const m = startMinuteOf(item);
        if (m < axis.startMinute) out.before.push(item);
        else if (m >= axis.endMinute) out.after.push(item);
        else out.inside.push(item);
    }
    return out;
}

/** Czy slot [minute, minute+15) leży poza godzinami otwarcia danego dnia (cieniowanie siatki). */
export function isOutsideOpening(minute: number, opening: { isOpen: boolean; openMinute: number; closeMinute: number } | undefined): boolean {
    if (!opening) return false;
    if (!opening.isOpen) return true;
    return minute < opening.openMinute || minute + SLOT_MINUTES > opening.closeMinute;
}
