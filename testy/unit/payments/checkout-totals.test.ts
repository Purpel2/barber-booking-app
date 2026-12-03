import { describe, it, expect } from "vitest";
import { CHAIR_TIP_PRESETS, computeCheckoutTotals } from "@/lib/finance/checkout-totals";

describe("Sumy kasy (wspólne dla serwera, recepcji i fotela)", () => {
    it("usługi + napiwek", () => {
        const t = computeCheckoutTotals({ servicesSubtotal: 80, manual: { type: "NONE", value: 0 }, tip: 20 });
        expect(t.total).toBe(100);
        expect(t.tip).toBe(20);
        expect(t.discountAmount).toBe(0);
    });

    it("wizyta opłacona online: tylko napiwek; bez napiwku 0", () => {
        expect(computeCheckoutTotals({ servicesSubtotal: 0, manual: { type: "NONE", value: 0 }, tip: 10 }).total).toBe(10);
        expect(computeCheckoutTotals({ servicesSubtotal: 0, manual: { type: "NONE", value: 0 }, tip: 0 }).total).toBe(0);
    });

    it("ujemny napiwek / rabat ponad kwotę nie daje ujemnej sumy", () => {
        const t = computeCheckoutTotals({ servicesSubtotal: 50, manual: { type: "FIXED", value: 500 }, tip: -5 });
        expect(t.total).toBeGreaterThanOrEqual(0);
        expect(t.tip).toBeGreaterThanOrEqual(0);
    });

    it("rabat ręczny tylko od usług: procent i kwota (nie ponad sumę)", () => {
        expect(computeCheckoutTotals({ servicesSubtotal: 120, manual: { type: "PERCENTAGE", value: 10 }, tip: 0 })).toMatchObject({ discountAmount: 12, total: 108 });
        expect(computeCheckoutTotals({ servicesSubtotal: 120, manual: { type: "FIXED", value: 20 }, tip: 5 })).toMatchObject({ discountAmount: 20, total: 105 });
        expect(computeCheckoutTotals({ servicesSubtotal: 80, manual: { type: "FIXED", value: 500 }, tip: 0 }).total).toBe(0);
    });

    it("szybkie napiwki: Brak, 5, 10, 20 zł", () => {
        expect([...CHAIR_TIP_PRESETS]).toEqual([0, 5, 10, 20]);
    });
});
