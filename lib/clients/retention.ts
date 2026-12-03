const DAY_MS = 86_400_000;
export const DEFAULT_REBOOK_GAP_DAYS = 28;
export const MIN_REBOOK_GAP_DAYS = 14;

export interface RetentionInfo {
    lastVisitAt: string | null;
    nextVisitAt: string | null;
    usualGapDays: number | null;
    daysSinceLastVisit: number | null;
    rebookAfterDays: number;
    isDueForRebook: boolean;
}

function median(values: number[]): number {
    const s = [...values].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * @param completedVisits starty zakończonych wizyt (dowolna kolejność)
 * @param upcomingVisits starty przyszłych, potwierdzonych wizyt
 */
export function computeRetention(completedVisits: Date[], upcomingVisits: Date[], now: Date): RetentionInfo {
    const past = completedVisits.filter((d) => d.getTime() <= now.getTime()).sort((a, b) => a.getTime() - b.getTime());
    const future = upcomingVisits.filter((d) => d.getTime() > now.getTime()).sort((a, b) => a.getTime() - b.getTime());

    const gaps: number[] = [];
    for (let i = 1; i < past.length; i++) {
        const g = (past[i].getTime() - past[i - 1].getTime()) / DAY_MS;
        if (g >= 1) gaps.push(g);
    }
    const usualGapDays = gaps.length ? Math.round(median(gaps)) : null;
    const rebookAfterDays = usualGapDays !== null ? Math.max(MIN_REBOOK_GAP_DAYS, usualGapDays) : DEFAULT_REBOOK_GAP_DAYS;

    const last = past.at(-1) ?? null;
    const daysSinceLastVisit = last ? Math.floor((now.getTime() - last.getTime()) / DAY_MS) : null;

    return {
        lastVisitAt: last?.toISOString() ?? null,
        nextVisitAt: future[0]?.toISOString() ?? null,
        usualGapDays,
        daysSinceLastVisit,
        rebookAfterDays,
        isDueForRebook: future.length === 0 && daysSinceLastVisit !== null && daysSinceLastVisit > rebookAfterDays,
    };
}

/** Sugerowana data kolejnej wizyty (dzień): ostatnia + odstęp, ale nie wcześniej niż jutro. */
export function suggestedRebookDate(lastVisitAt: Date | null, rebookAfterDays: number, now: Date): Date {
    const tomorrow = new Date(now.getTime() + DAY_MS);
    if (!lastVisitAt) return tomorrow;
    const target = new Date(lastVisitAt.getTime() + rebookAfterDays * DAY_MS);
    return target.getTime() > tomorrow.getTime() ? target : tomorrow;
}
