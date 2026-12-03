/** Dzień przesunięty o podaną liczbę dni (YYYY-MM-DD). */
export function addDaysKey(dayKey: string, days: number): string {
    const [y, m, d] = dayKey.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10);
}

/** Dzień tygodnia ISO (1 = pon … 7 = nd). */
export function isoWeekday(dayKey: string): number {
    const [y, m, d] = dayKey.split("-").map(Number);
    const js = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
    return js === 0 ? 7 : js;
}

/** Poniedziałek tygodnia, do którego należy dzień. */
export function mondayOf(dayKey: string): string {
    return addDaysKey(dayKey, 1 - isoWeekday(dayKey));
}

const labelFormatter = new Intl.DateTimeFormat("pl-PL", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const longFormatter = new Intl.DateTimeFormat("pl-PL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** Etykieta dnia do nagłówków (krótka albo długa). */
export function dayLabel(dayKey: string, long = false): string {
    const [y, m, d] = dayKey.split("-").map(Number);
    return (long ? longFormatter : labelFormatter).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

/** Minuty od północy w formacie HH:mm. */
export const minuteToHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
