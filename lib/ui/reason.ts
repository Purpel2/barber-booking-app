export const OTHER_REASON = "Inne";

export interface ReasonValue {
    choice: string;
    custom: string;
}

export const REASON_MIN = 3;
export const REASON_MAX = 200;

/** Tekst powodu do zapisu; null = niepełny wybór („Inne” bez treści). */
export function reasonText(v: ReasonValue): string | null {
    if (v.choice !== OTHER_REASON) return v.choice.trim() || null;
    const t = v.custom.trim().replace(/\s+/g, " ");
    return t.length >= REASON_MIN ? t.slice(0, REASON_MAX) : null;
}

/** „Inne” wybrane, ale tekst za krótki – blokuje zapis także w polach opcjonalnych. */
export function reasonIncomplete(v: ReasonValue): boolean {
    return v.choice === OTHER_REASON && reasonText(v) === null;
}

export const NO_REASON = "";

export const RESCHEDULE_REASONS = ["Na prośbę klienta", "Dyspozycyjność fryzjera", "Przesunięcie organizacyjne", "Inny termin uzgodniony telefonicznie"];
export const CANCEL_REASONS = ["Na prośbę klienta", "Choroba / nieobecność barbera", "Brak kontaktu z klientem", "Zmiana organizacyjna salonu"];
export const BLOCK_REASONS = ["Przerwa", "Szkolenie", "Spotkanie", "Sprzątanie / serwis", "Sprawy prywatne"];
export const EXCEPTION_REASONS = ["Urlop", "Choroba (L4)", "Szkolenie", "Zamiana dni", "Sprawy prywatne"];
