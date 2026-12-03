export type PromoDiscountType = "PERCENTAGE" | "FIXED_AMOUNT";

export interface MembershipPromoPlan {
    planId: string;
    discountType: PromoDiscountType;
    discountValue: number;
    stripeCouponId: string | null;
}

export interface MembershipPromo {
    id: string;
    name: string;
    endDate: string;
    plans: MembershipPromoPlan[];
}

/** Cena pierwszego miesiąca w pełnych złotych (w dół), nie mniej niż 0. */
export function firstMonthPrice(price: number, d: { discountType: PromoDiscountType; discountValue: number }): number {
    const raw = d.discountType === "PERCENTAGE" ? price * (1 - d.discountValue / 100) : price - d.discountValue;
    return Math.max(0, Math.floor(raw + 1e-9));
}

/** Kwota kuponu Stripe w groszach (cena − cena 1. miesiąca). */
export function couponAmountOff(price: number, d: { discountType: PromoDiscountType; discountValue: number }): number {
    return Math.round((price - firstMonthPrice(price, d)) * 100);
}

/** Najkorzystniejsza dla klienta trwająca promocja dla planu (tylko pozycje z kuponem Stripe). */
export function bestPromoForPlan(planId: string, price: number, promos: MembershipPromo[]): { promo: MembershipPromo; item: MembershipPromoPlan; firstMonth: number } | null {
    let best: { promo: MembershipPromo; item: MembershipPromoPlan; firstMonth: number } | null = null;
    for (const promo of promos) {
        const item = promo.plans.find((p) => p.planId === planId);
        if (!item?.stripeCouponId) continue;
        const firstMonth = firstMonthPrice(price, item);
        if (firstMonth >= price) continue;
        if (!best || firstMonth < best.firstMonth) best = { promo, item, firstMonth };
    }
    return best;
}

/** Opis rabatu promocji, np. „−20%” albo „−15 zł”. */
export function promoLabel(d: { discountType: PromoDiscountType; discountValue: number }): string {
    const v = Number.isInteger(d.discountValue) ? String(d.discountValue) : d.discountValue.toFixed(2).replace(".", ",");
    return d.discountType === "PERCENTAGE" ? `−${v}%` : `−${v} zł`;
}

/** Walidacja rabatu dla planu; zwraca komunikat błędu albo null. */
export function validatePlanDiscount(planName: string, price: number, d: { discountType: PromoDiscountType; discountValue: number }): string | null {
    const v = Number(d.discountValue);
    if (!(v > 0)) return `„${planName}”: rabat musi być większy od zera.`;
    if (d.discountType === "PERCENTAGE" && (v >= 100 || !Number.isInteger(v))) return `„${planName}”: rabat procentowy to liczba całkowita od 1 do 99.`;
    if (d.discountType === "FIXED_AMOUNT" && v >= price) return `„${planName}”: rabat kwotowy musi być mniejszy niż cena planu (${price} zł).`;
    return null;
}
