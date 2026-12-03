export interface CheckoutTotalsInput {
    servicesSubtotal: number;
    manual: { type: "NONE" | "PERCENTAGE" | "FIXED"; value: number };
    tip: number;
}

export interface CheckoutTotals {
    servicesSubtotal: number;
    manualDiscount: number;
    discountAmount: number;
    tip: number;
    total: number;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Rabat ręczny od sumy usług: procent (0–100) albo kwota (nie więcej niż suma). */
export function computeManualDiscount(subtotal: number, manual: CheckoutTotalsInput["manual"]): number {
    const value = Number.isFinite(manual.value) ? manual.value : 0;
    if (manual.type === "PERCENTAGE" && value > 0) return round2(subtotal * (Math.min(100, value) / 100));
    if (manual.type === "FIXED" && value > 0) return Math.min(subtotal, round2(value));
    return 0;
}

/** Sumy rachunku (patrz opis modułu); zaokrąglenie do grosza, „do zapłaty” nigdy poniżej zera. */
export function computeCheckoutTotals(input: CheckoutTotalsInput): CheckoutTotals {
    const servicesSubtotal = round2(Math.max(0, input.servicesSubtotal || 0));
    const manualDiscount = computeManualDiscount(servicesSubtotal, input.manual);
    const tip = Math.max(0, round2(input.tip || 0));
    return {
        servicesSubtotal,
        manualDiscount,
        discountAmount: manualDiscount,
        tip,
        total: Math.max(0, round2(servicesSubtotal - manualDiscount + tip)),
    };
}

export const CHAIR_TIP_PRESETS = [0, 5, 10, 20] as const;
