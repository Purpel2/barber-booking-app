/**
 * Pakiet z etykietą „Najczęściej wybierany”: najwięcej aktywnych subskrypcji, co najmniej `minSubscribers`.
 * Przy remisie albo wyłączonej etykiecie (null) żaden pakiet jej nie dostaje.
 * @param counts - Aktywne subskrypcje na pakiet (tylko pakiety w sprzedaży).
 * @param minSubscribers - Próg z ustawień albo null.
 */
export function pickPopularPlanId(counts: { planId: string; count: number }[], minSubscribers: number | null | undefined): string | null {
    if (minSubscribers == null || counts.length === 0) return null;
    const max = Math.max(...counts.map((c) => c.count));
    if (max < Math.max(1, minSubscribers)) return null;
    const leaders = counts.filter((c) => c.count === max);
    return leaders.length === 1 ? leaders[0].planId : null;
}
