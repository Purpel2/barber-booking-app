export type NavBadgeKey =
    | "calendarUnsettled"
    | "myChairNext"
    | "unreadInquiries"
    | "pendingReviews"
    | "pendingPortfolio"
    | "cashShiftStale";

export type NavBadgeValue =
    | { kind: "count"; value: number }
    | { kind: "text"; value: string; tone?: "primary" | "success" }
    | { kind: "dot"; title: string };

export type NavBadges = Partial<Record<NavBadgeKey, NavBadgeValue>>;

export const NAV_BADGE_COUNT_CAP = 9;

/** Etykieta licznika z limitem "9+". */
export function formatBadgeCount(value: number): string {
    return value > NAV_BADGE_COUNT_CAP ? `${NAV_BADGE_COUNT_CAP}+` : String(value);
}

/** Minuty do następnego klienta w zapisie barberskim: "12'", "1h 05'". */
export function formatMinutesToNext(minutes: number): string {
    const m = Math.max(0, Math.round(minutes));
    if (m < 60) return `${m}'`;
    const h = Math.floor(m / 60);
    const rest = m % 60;
    return rest === 0 ? `${h}h` : `${h}h ${String(rest).padStart(2, "0")}'`;
}

/**
 * Podsumowanie grupy zwiniętej: suma liczników + kropka, gdy w grupie jest wskaźnik bez liczby.
 * Teksty (np. minuty do klienta) nie są sumowane.
 */
export function summarizeGroupBadges(values: (NavBadgeValue | undefined)[]): { count: number; hasDot: boolean } {
    let count = 0;
    let hasDot = false;
    for (const v of values) {
        if (!v) continue;
        if (v.kind === "count") count += v.value;
        else if (v.kind === "dot") hasDot = true;
    }
    return { count, hasDot };
}

export const NAV_BADGES_REFRESH_EVENT = "freshcut:nav-badges:refresh";

/** Prosi wszystkie widoki panelu o odświeżenie liczników w nawigacji. */
export function requestNavBadgesRefresh(): void {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event(NAV_BADGES_REFRESH_EVENT));
}

export const CASH_SHIFT_STALE_HOURS = 14;
