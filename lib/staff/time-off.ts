const dayIndex = (k: string) => {
    const [y, m, d] = k.split("-").map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
};

export const TIME_OFF_MAX_DAYS = 62;
export const TIME_OFF_REASON_MAX = 300;
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export type TimeOffStatusValue = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

export interface TimeOffRequestView {
    id: string;
    barberId: string;
    barberName: string;
    startDate: string;
    endDate: string;
    days: number;
    reason: string | null;
    status: TimeOffStatusValue;
    reviewNote: string | null;
    reviewedByName: string | null;
    reviewedAt: string | null;
    createdAt: string;
}

/** Zwraca komunikat błędu albo null. `today` = dzisiejszy dzień w strefie salonu (YYYY-MM-DD). */
export function validateTimeOffRange(startDate: string, endDate: string, today: string): string | null {
    if (!DAY_KEY_RE.test(startDate) || !DAY_KEY_RE.test(endDate)) return "Podaj poprawne daty.";
    if (startDate > endDate) return "Data końcowa nie może być wcześniejsza niż początkowa.";
    if (startDate < today) return "Wniosek może dotyczyć tylko przyszłych dni.";
    if (countTimeOffDays(startDate, endDate) > TIME_OFF_MAX_DAYS) {
        return `Jeden wniosek może obejmować maksymalnie ${TIME_OFF_MAX_DAYS} dni.`;
    }
    return null;
}

/** Liczba dni urlopu w zakresie (włącznie). */
export function countTimeOffDays(startDate: string, endDate: string): number {
    return Math.max(0, dayIndex(endDate) - dayIndex(startDate) + 1);
}

/** Czy dwa zakresy dni (włącznie) nachodzą na siebie. */
export function rangesOverlap(a: { startDate: string; endDate: string }, b: { startDate: string; endDate: string }): boolean {
    return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

/** Dozwolone przejścia statusu. */
export function canTransition(from: TimeOffStatusValue, to: TimeOffStatusValue): boolean {
    if (from !== "PENDING") return false;
    return to === "APPROVED" || to === "REJECTED" || to === "CANCELLED";
}
