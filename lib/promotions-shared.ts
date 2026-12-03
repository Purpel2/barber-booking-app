export type ServicePromoTarget = "ALL_SERVICES" | "CATEGORY" | "SPECIFIC_SERVICE" | "ITEMS";
export type ProductPromoTarget = "ALL_PRODUCTS" | "PRODUCT_CATEGORY" | "SPECIFIC_PRODUCT";
export type PromoTargetType = ServicePromoTarget | ProductPromoTarget;

export const SERVICE_PROMO_TARGETS: readonly ServicePromoTarget[] = ["ALL_SERVICES", "CATEGORY", "SPECIFIC_SERVICE", "ITEMS"];

export type PromoPricingMode = "FIXED_PRICE" | "AMOUNT_OFF" | "PERCENT_OFF";

export interface PromoItemPricing {
    serviceId: string;
    pricingMode: PromoPricingMode;
    value: number;
}

/**
 * Cena pozycji po promocji od ceny katalogowej (stawki barbera). Procent jak w promocjach kategorii:
 * rabat zaokrąglony do pełnych złotych. Cena nigdy nie spada poniżej 0.
 */
export function priceForPromoItem(item: Pick<PromoItemPricing, "pricingMode" | "value">, listPrice: number): number {
    if (item.pricingMode === "FIXED_PRICE") return Math.max(0, item.value);
    if (item.pricingMode === "AMOUNT_OFF") return Math.max(0, listPrice - item.value);
    return Math.max(0, listPrice - Math.round((listPrice * item.value) / 100));
}

/** Walidacja pozycji w kreatorze i w akcji serwerowej: cena > 0 i niższa od ceny bazowej. */
export function validatePromoItem(item: Pick<PromoItemPricing, "pricingMode" | "value">, basePrice: number): { error: string } | { price: number; percentOff: number; warning: string | null } {
    if (!(item.value > 0)) return { error: "Wartość musi być większa od zera." };
    if (item.pricingMode === "PERCENT_OFF" && item.value >= 100) return { error: "Rabat procentowy musi być mniejszy niż 100%." };
    const price = priceForPromoItem(item, basePrice);
    if (price <= 0) return { error: "Cena promocyjna musi być większa od 0 zł." };
    if (price >= basePrice) return { error: "Cena promocyjna musi być niższa od ceny bazowej." };
    const percentOff = item.pricingMode === "PERCENT_OFF" ? item.value : Math.round(((basePrice - price) / basePrice) * 100);
    return { price, percentOff, warning: percentOff > 50 ? `Rabat ${percentOff}% — upewnij się, że to zamierzone.` : null };
}

export interface ActivePromoItem {
    id: string;
    name: string;
    discountType: "PERCENTAGE" | "FIXED_AMOUNT";
    discountValue: number;
    targetType: PromoTargetType;
    targetId?: string | null;
    startDate?: Date | string;
    endDate?: Date | string;
    daysOfWeek?: number[];
    startMinute?: number | null;
    endMinute?: number | null;
    items?: PromoItemPricing[];
}

export interface ServicePriceCalculation {
    basePrice: number;
    discountedPrice?: number;
    promoBadge?: string;
    promoName?: string;
    promotionId?: string;
    offPeakOffers?: string[];
}

export interface PromotionTimeContext {
    at: Date;
    dayOfWeek: number;
    minute: number;
}

const DAY_SHORT = ["", "pon", "wt", "śr", "czw", "pt", "sob", "nd"];

/** Czy promocja ma ograniczenia off-peak (dzień tygodnia lub godziny). */
export function isOffPeakPromotion(promo: Pick<ActivePromoItem, "daysOfWeek" | "startMinute" | "endMinute">): boolean {
    return (promo.daysOfWeek?.length ?? 0) > 0 || promo.startMinute != null || promo.endMinute != null;
}

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Czytelny opis warunku off-peak, np. "wt, śr · przed 12:00". */
export function describeOffPeakWindow(promo: Pick<ActivePromoItem, "daysOfWeek" | "startMinute" | "endMinute">): string {
    const parts: string[] = [];
    const days = [...(promo.daysOfWeek ?? [])].sort((a, b) => a - b);
    if (days.length > 0 && days.length < 7) parts.push(days.map((d) => DAY_SHORT[d] ?? "?").join(", "));
    const start = promo.startMinute ?? null;
    const end = promo.endMinute ?? null;
    if (start != null && end != null) parts.push(`${hhmm(start)}–${hhmm(end)}`);
    else if (end != null) parts.push(`przed ${hhmm(end)}`);
    else if (start != null) parts.push(`od ${hhmm(start)}`);
    return parts.join(" · ");
}

/** Czy promocja obowiązuje dla wizyty rozpoczynającej się w zadanym momencie. */
export function promotionAppliesAt(promo: ActivePromoItem, ctx: PromotionTimeContext): boolean {
    if (promo.startDate && new Date(promo.startDate).getTime() > ctx.at.getTime()) return false;
    if (promo.endDate && new Date(promo.endDate).getTime() < ctx.at.getTime()) return false;
    if ((promo.daysOfWeek?.length ?? 0) > 0 && !promo.daysOfWeek!.includes(ctx.dayOfWeek)) return false;
    if (promo.startMinute != null && ctx.minute < promo.startMinute) return false;
    if (promo.endMinute != null && ctx.minute >= promo.endMinute) return false;
    return true;
}

/**
 * Kolizje promocji z innymi aktywnymi promocjami (nakładające się daty i ta sama usługa).
 * Nie blokują zapisu: przy wycenie wygrywa niższa cena.
 */
export function findPromotionCollisions(
    draft: { id?: string; startDate: string; endDate: string; serviceIds: string[] },
    promos: { id: string; name: string; isActive: boolean; targetType: string; targetId?: string | null; startDate: string; endDate: string; items?: { serviceId: string }[] }[],
    services: { id: string; name: string; category: string }[]
): { serviceName: string; promotionName: string }[] {
    const from = `${draft.startDate}T00:00:00`;
    const to = `${draft.endDate}T23:59:59`;
    const out: { serviceName: string; promotionName: string }[] = [];
    for (const p of promos) {
        if (!p.isActive || p.id === draft.id) continue;
        if (p.endDate.slice(0, 19) < from || p.startDate.slice(0, 19) > to) continue;
        for (const sid of draft.serviceIds) {
            const svc = services.find((s) => s.id === sid);
            if (!svc) continue;
            const hit =
                p.targetType === "ALL_SERVICES" ||
                (p.targetType === "CATEGORY" && p.targetId === svc.category) ||
                (p.targetType === "SPECIFIC_SERVICE" && (p.targetId ?? "").split(",").map((x) => x.trim()).includes(sid)) ||
                (p.targetType === "ITEMS" && (p.items ?? []).some((i) => i.serviceId === sid));
            if (hit) out.push({ serviceName: svc.name, promotionName: p.name });
        }
    }
    return out;
}
