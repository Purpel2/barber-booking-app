export interface FocusAppointment {
    id: string;
    status: string;
    startMinute: number;
}

export type FocusPrimary = "START" | "CHECKOUT" | "NEXT" | "NONE";

export interface FocusState<T extends FocusAppointment> {
    current: T | null;
    upNext: T[];
    primary: FocusPrimary;
}

const WAITING = "CONFIRMED";

/**
 * - klient w fotelu (IN_PROGRESS) → „Zakończ i rozlicz”,
 * - tuż po rozliczeniu (`justFinishedId`) → „Następny klient” z rozliczoną wizytą jako bieżącą, dopóki barber nie przejdzie dalej,
 * - inaczej najbliższa oczekująca → „Rozpocznij wizytę”,
 * - brak → NONE.
 */
export function resolveFocusState<T extends FocusAppointment>(appointments: readonly T[], justFinishedId: string | null = null): FocusState<T> {
    const sorted = [...appointments].sort((a, b) => a.startMinute - b.startMinute);
    const waiting = sorted.filter((a) => a.status === WAITING);
    const inChair = sorted.find((a) => a.status === "IN_PROGRESS") ?? null;

    if (inChair) {
        return { current: inChair, upNext: waiting.slice(0, 2), primary: "CHECKOUT" };
    }
    const finished = justFinishedId ? sorted.find((a) => a.id === justFinishedId) ?? null : null;
    if (finished) {
        return { current: finished, upNext: waiting.slice(0, 2), primary: waiting.length > 0 ? "NEXT" : "NONE" };
    }
    if (waiting.length > 0) {
        return { current: waiting[0], upNext: waiting.slice(1, 3), primary: "START" };
    }
    return { current: null, upNext: [], primary: "NONE" };
}

export const FOCUS_PRIMARY_LABEL: Record<FocusPrimary, string> = {
    START: "Rozpocznij wizytę",
    CHECKOUT: "Zakończ i rozlicz",
    NEXT: "Następny klient",
    NONE: "Brak kolejnych wizyt",
};

/** Postęp przytrzymania (0–1) – wyjście z trybu fotela bez PIN-u (W5-02). */
export function longPressProgress(heldMs: number, requiredMs: number): number {
    if (requiredMs <= 0) return 1;
    return Math.min(1, Math.max(0, heldMs / requiredMs));
}
