export interface OpeningHour {
    dayOfWeek: number;
    isOpen: boolean;
    openMinute: number;
    closeMinute: number;
}

export const WEEKDAY_LABELS = ["Poniedziałek", "Wtorek", "Środa", "Czwartek", "Piątek", "Sobota", "Niedziela"] as const;

/** Propozycja dla pustej konfiguracji w edytorze: Pn–Pt 09:00–20:00, weekend zamknięty. */
export const DEFAULT_OPENING_HOURS: OpeningHour[] = [1, 2, 3, 4, 5, 6, 7].map((d) => ({
    dayOfWeek: d,
    isOpen: d <= 5,
    openMinute: 540,
    closeMinute: 1200,
}));

/** Dzień bez zapisanego wiersza w skonfigurowanym salonie jest zamknięty. */
export const closedDay = (dayOfWeek: number): OpeningHour => ({ dayOfWeek, isOpen: false, openMinute: 540, closeMinute: 1200 });

/** ISO dzień tygodnia dla klucza "YYYY-MM-DD" (niezależnie od strefy serwera). */
export function isoDayOfWeekFromKey(dayKey: string): number {
    const [y, m, d] = dayKey.split("-").map(Number);
    const js = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
    return js === 0 ? 7 : js;
}

/**
 * Sortuje 1..7. Pusta konfiguracja → propozycja domyślna (edytor). Skonfigurowany salon → brakujący dzień = zamknięty.
 */
export function normalizeOpeningHours(rows: OpeningHour[]): OpeningHour[] {
    if (rows.length === 0) return DEFAULT_OPENING_HOURS.map((d) => ({ ...d }));
    return DEFAULT_OPENING_HOURS.map((def) => {
        const row = rows.find((r) => r.dayOfWeek === def.dayOfWeek);
        return row ? { dayOfWeek: row.dayOfWeek, isOpen: row.isOpen, openMinute: row.openMinute, closeMinute: row.closeMinute } : closedDay(def.dayOfWeek);
    });
}

/** Godziny otwarcia dla dnia tygodnia (zamknięte, gdy brak wiersza). */
export function openingForDay(hours: OpeningHour[], dayOfWeek: number): OpeningHour {
    return hours.find((h) => h.dayOfWeek === dayOfWeek) ?? closedDay(dayOfWeek);
}

/** Przycina godziny pracy do godzin otwarcia. null = brak pracy (salon zamknięty lub brak części wspólnej). */
export function clampToOpening(
    work: { startMinute: number; endMinute: number } | null,
    opening: OpeningHour
): { startMinute: number; endMinute: number } | null {
    if (!work || !opening.isOpen) return null;
    const startMinute = Math.max(work.startMinute, opening.openMinute);
    const endMinute = Math.min(work.endMinute, opening.closeMinute);
    return endMinute > startMinute ? { startMinute, endMinute } : null;
}

/** Walidacja formularza ustawień. */
export function validateOpeningHours(rows: OpeningHour[]): string | null {
    if (rows.length !== 7 || new Set(rows.map((r) => r.dayOfWeek)).size !== 7) return "Podaj godziny dla wszystkich 7 dni tygodnia.";
    for (const r of rows) {
        if (r.dayOfWeek < 1 || r.dayOfWeek > 7) return "Nieprawidłowy dzień tygodnia.";
        if (!r.isOpen) continue;
        if (!Number.isInteger(r.openMinute) || !Number.isInteger(r.closeMinute) || r.openMinute < 0 || r.closeMinute > 1440) {
            return `${WEEKDAY_LABELS[r.dayOfWeek - 1]}: nieprawidłowa godzina.`;
        }
        if (r.closeMinute - r.openMinute < 60) return `${WEEKDAY_LABELS[r.dayOfWeek - 1]}: salon musi być otwarty co najmniej 1 godzinę.`;
    }
    if (!rows.some((r) => r.isOpen)) return "Salon musi być otwarty co najmniej jeden dzień w tygodniu.";
    return null;
}

/** Minuty od północy w formacie HH:mm. */
export const minuteToHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** Godzina HH:mm w minutach od północy (NaN dla nieprawidłowej wartości). */
export const hhmmToMinute = (v: string) => {
    const [h, m] = v.split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN;
};
