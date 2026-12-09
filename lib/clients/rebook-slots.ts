export const REBOOK_ANY_BARBER = "ANY";

export interface RebookSlot {
    time: string;
    barberId: string;
    barberName: string;
}

/**
 * Wolne godziny dnia: przy jednym barberze jego sloty, przy „Dowolnym” – każda godzina raz, u barbera,
 * który ma ją wolną i jest pierwszy na liście (lista w kolejności preferencji: ostatni barber klienta najpierw).
 */
export function pickRebookSlots(perBarber: { barberId: string; barberName: string; free: string[] }[], limit = 24): RebookSlot[] {
    const byTime = new Map<string, RebookSlot>();
    for (const b of perBarber) {
        for (const time of b.free) if (!byTime.has(time)) byTime.set(time, { time, barberId: b.barberId, barberName: b.barberName });
    }
    return [...byTime.values()].sort((a, b) => a.time.localeCompare(b.time)).slice(0, limit);
}
