export type ScheduleView = "day" | "week" | "month";
export const SCHEDULE_VIEWS: { id: ScheduleView; label: string }[] = [
    { id: "day", label: "Dzień" },
    { id: "week", label: "Tydzień" },
    { id: "month", label: "Miesiąc" },
];

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Widok grafiku z parametru (domyślnie tydzień). */
export function parseScheduleView(v: string | undefined): ScheduleView {
    return v === "day" || v === "month" ? v : "week";
}

/** Dzień z parametru albo `fallback`, gdy wartość nie jest poprawną datą. */
export function parseDayKey(v: string | undefined, fallback: string): string {
    if (!v || !DAY_KEY_RE.test(v)) return fallback;
    const [y, m, d] = v.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? v : fallback;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Pierwszy dzień miesiąca dnia. */
export function monthStart(dayKey: string): string {
    return `${dayKey.slice(0, 7)}-01`;
}

/** Pierwszy dzień miesiąca przesuniętego o podaną liczbę miesięcy. */
export function addMonthsKey(dayKey: string, months: number): string {
    const [y, m] = dayKey.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + months, 1));
    return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-01`;
}

/** Wszystkie dni miesiąca (YYYY-MM-DD). */
export function daysInMonth(dayKey: string): string[] {
    const [y, m] = dayKey.split("-").map(Number);
    const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return Array.from({ length: count }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`);
}

/**
 * Siatka miesiąca od poniedziałku: tygodnie po 7 komórek, `null` = dzień spoza miesiąca.
 */
export function buildMonthGrid(dayKey: string): (string | null)[][] {
    const days = daysInMonth(dayKey);
    const [y, m] = dayKey.split("-").map(Number);
    const js = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const lead = (js + 6) % 7;
    const cells: (string | null)[] = [...Array(lead).fill(null), ...days];
    while (cells.length % 7 !== 0) cells.push(null);
    const weeks: (string | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    return weeks;
}

/** Dzielenie listy na porcje – miesiąc wczytujemy tygodniami, nie 31 równoległymi zapytaniami. */
export function chunk<T>(items: readonly T[], size: number): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
    return out;
}
