export type BlockMode = "ONCE" | "RANGE" | "WEEKLY";

export interface BlockFormState {
    mode: BlockMode;
    date: string;
    rangeFrom: string;
    rangeTo: string;
    weekdays: number[];
    weeklyFrom: string;
    weeklyUntil: string;
    isAllDay: boolean;
    startMinute: number;
    endMinute: number;
}

export interface BlockDates {
    startDate: string | undefined;
    endDate: string | undefined;
    daysOfWeek: number[];
    isRecurring: boolean;
    isAllDay: boolean;
    startMinute: number;
    endMinute: number;
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Daty blokady z formularza (jednorazowa, zakres albo co tydzień) albo komunikat błędu walidacji. */
export function buildBlockDates(f: BlockFormState): { error: string } | BlockDates {
    if (!f.isAllDay && f.startMinute >= f.endMinute) return { error: "Godzina zakończenia musi być późniejsza niż godzina rozpoczęcia." };
    const time = { isAllDay: f.isAllDay, startMinute: f.isAllDay ? 0 : f.startMinute, endMinute: f.isAllDay ? 1440 : f.endMinute };
    if (f.mode === "ONCE") {
        if (!DAY_KEY.test(f.date)) return { error: "Podaj datę blokady." };
        return { startDate: f.date, endDate: f.date, daysOfWeek: [], isRecurring: false, ...time };
    }
    if (f.mode === "RANGE") {
        if (!DAY_KEY.test(f.rangeFrom) || !DAY_KEY.test(f.rangeTo)) return { error: "Podaj datę początkową i końcową." };
        if (f.rangeFrom > f.rangeTo) return { error: "Data końcowa nie może być wcześniejsza niż początkowa." };
        return { startDate: f.rangeFrom, endDate: f.rangeTo, daysOfWeek: [], isRecurring: false, ...time };
    }
    const days = [...new Set(f.weekdays)].filter((d) => d >= 1 && d <= 7).sort();
    if (days.length === 0) return { error: "Wybierz co najmniej jeden dzień tygodnia." };
    if (f.weeklyUntil) {
        if (!DAY_KEY.test(f.weeklyFrom) || !DAY_KEY.test(f.weeklyUntil)) return { error: "Podaj poprawne daty." };
        if (f.weeklyFrom > f.weeklyUntil) return { error: "Data „do” nie może być wcześniejsza niż „od”." };
        return { startDate: f.weeklyFrom, endDate: f.weeklyUntil, daysOfWeek: days, isRecurring: true, ...time };
    }
    return { startDate: undefined, endDate: undefined, daysOfWeek: days, isRecurring: true, ...time };
}

const SHORT = ["", "Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Nd"];
/** Opis blokady do listy, np. „Co tydzień: pon, śr · 12:00–13:00 · bez końca”. */
export function describeBlock(d: BlockDates): string {
    const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const time = d.isAllDay ? "cały dzień" : `${hm(d.startMinute)}–${hm(d.endMinute)}`;
    const fmt = (k: string) => k.split("-").reverse().join(".");
    if (d.daysOfWeek.length > 0) {
        const days = d.daysOfWeek.map((x) => SHORT[x]).join(", ");
        return d.startDate ? `Co tydzień: ${days} · ${time} · ${fmt(d.startDate)}–${fmt(d.endDate!)}` : `Co tydzień: ${days} · ${time} · bez końca`;
    }
    if (d.startDate === d.endDate) return `${fmt(d.startDate!)} · ${time}`;
    return `${fmt(d.startDate!)}–${fmt(d.endDate!)} · ${time}`;
}
