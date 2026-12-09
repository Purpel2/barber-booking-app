export interface BlockLike {
    scope: string;
    barberIds: string[];
    startDate?: string | null;
    endDate?: string | null;
    daysOfWeek?: number[] | null;
    dayOfWeek?: number | null;
}

/** Czy blokada dotyczy całego salonu. */
export const isSalonWideBlock = (b: Pick<BlockLike, "scope">) => b.scope !== "BARBER";

/**
 * `barberId` undefined: dopasowanie tylko po dacie (np. widok tygodnia/miesiąca liczy blokady wszystkich barberów).
 */
export function blockAppliesTo(b: BlockLike, target: { dateStr: string; dayOfWeek: number; barberId?: string }): boolean {
    if (b.scope === "BARBER" && target.barberId !== undefined && !b.barberIds.includes(target.barberId)) return false;
    const days = b.daysOfWeek ?? [];
    if (b.startDate) {
        const endDate = b.endDate || b.startDate;
        if (target.dateStr < b.startDate || target.dateStr > endDate) return false;
        if (days.length > 0) return days.includes(target.dayOfWeek);
        if (b.dayOfWeek && b.dayOfWeek !== target.dayOfWeek) return false;
        return true;
    }
    if (days.length > 0) return days.includes(target.dayOfWeek);
    return Boolean(b.dayOfWeek && b.dayOfWeek === target.dayOfWeek);
}

/** Zakres minut blokady (całodniowa = 0–1440). */
export function blockRange(b: { isAllDay?: boolean | null; startMinute?: number | null; endMinute?: number | null }): { startMinute: number; endMinute: number } {
    if (b.isAllDay) return { startMinute: 0, endMinute: 1440 };
    return { startMinute: b.startMinute ?? 0, endMinute: b.endMinute ?? 1440 };
}

/** Wycinek blokady widoczny na osi siatki – null, gdy blokada jest w całości poza osią. */
export function clipToAxis(range: { startMinute: number; endMinute: number }, axis: { startMinute: number; endMinute: number }): { startMinute: number; endMinute: number } | null {
    const startMinute = Math.max(range.startMinute, axis.startMinute);
    const endMinute = Math.min(range.endMinute, axis.endMinute);
    return endMinute > startMinute ? { startMinute, endMinute } : null;
}
