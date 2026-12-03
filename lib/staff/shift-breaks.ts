export interface ShiftBreak {
    startMinute: number;
    endMinute: number;
    name: string;
}

const isMinute = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1440;

/** null = brak zapisanych przerw (użyj grafiku stałego); [] = świadomie bez przerw. Śmieci w JSON są pomijane. */
export function parseShiftBreaks(raw: unknown): ShiftBreak[] | null {
    if (raw == null) return null;
    if (!Array.isArray(raw)) return null;
    return raw
        .filter((b): b is Record<string, unknown> => typeof b === "object" && b !== null)
        .filter((b) => isMinute(b.startMinute) && isMinute(b.endMinute) && (b.endMinute as number) > (b.startMinute as number))
        .map((b) => ({ startMinute: b.startMinute as number, endMinute: b.endMinute as number, name: typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 40) : "Przerwa" }))
        .sort((a, b) => a.startMinute - b.startMinute);
}

/** Przerwy w granicach zmiany (przerwa poza zmianą po skróceniu godzin nie blokuje slotów). */
export function clipBreaksToShift(breaks: ShiftBreak[], startMinute: number, endMinute: number): ShiftBreak[] {
    return breaks
        .map((b) => ({ ...b, startMinute: Math.max(b.startMinute, startMinute), endMinute: Math.min(b.endMinute, endMinute) }))
        .filter((b) => b.endMinute > b.startMinute);
}

/** Błąd walidacji przerw zmiany (poza godzinami zmiany albo nakładające się) albo null. */
export function validateShiftBreaks(breaks: ShiftBreak[], startMinute: number, endMinute: number): string | null {
    for (const b of breaks) {
        if (b.startMinute < startMinute || b.endMinute > endMinute) return "Przerwa musi mieścić się w godzinach zmiany.";
    }
    for (let i = 1; i < breaks.length; i++) if (breaks[i].startMinute < breaks[i - 1].endMinute) return "Przerwy nie mogą na siebie zachodzić.";
    return null;
}
