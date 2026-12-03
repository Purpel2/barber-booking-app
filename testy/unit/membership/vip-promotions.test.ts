import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { bestPromoForPlan, couponAmountOff, firstMonthPrice, promoLabel, validatePlanDiscount, type MembershipPromo, type MembershipPromoPlan } from "@/lib/membership/promo-shared";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const src = (p: string) => readFileSync(ROOT + p, "utf8");
const item = (planId: string, discountValue: number, over: Partial<MembershipPromoPlan> = {}): MembershipPromoPlan => ({
    planId,
    discountType: "PERCENTAGE",
    discountValue,
    stripeCouponId: `co_${planId}_${discountValue}`,
    ...over,
});
const promo = (id: string, plans: MembershipPromoPlan[]): MembershipPromo => ({ id, name: id, endDate: "2026-12-31T22:59:59.999Z", plans });

describe("promocja Klubu VIP — pierwszy miesiąc, rabat per plan", () => {
    it("cena 1. miesiąca w pełnych złotych, zaokrąglona w dół; kupon = różnica co do grosza", () => {
        expect(firstMonthPrice(199, { discountType: "PERCENTAGE", discountValue: 30 })).toBe(139);
        expect(firstMonthPrice(149, { discountType: "PERCENTAGE", discountValue: 15 })).toBe(126);
        expect(firstMonthPrice(199, { discountType: "FIXED_AMOUNT", discountValue: 49.5 })).toBe(149);
        expect(couponAmountOff(199, { discountType: "PERCENTAGE", discountValue: 30 })).toBe(6000);
        expect(couponAmountOff(149, { discountType: "PERCENTAGE", discountValue: 15 })).toBe(2300);
    });
    it("różne rabaty dla planów, plan nieobjęty nie dostaje rabatu", () => {
        const promos = [promo("zima", [item("basic", 10), item("sharp", 15), item("prime", 20)]), promo("tylko-prime", [item("prime", 25)])];
        expect(bestPromoForPlan("basic", 99, promos)?.firstMonth).toBe(89);
        expect(bestPromoForPlan("sharp", 149, promos)?.firstMonth).toBe(126);
        expect(bestPromoForPlan("prime", 199, promos)?.promo.id).toBe("tylko-prime");
        expect(bestPromoForPlan("other", 199, promos)).toBeNull();
        expect(bestPromoForPlan("basic", 99, [promo("x", [item("basic", 10, { stripeCouponId: null })])])).toBeNull();
    });
    it("walidacja i etykiety", () => {
        expect(validatePlanDiscount("Prime", 199, { discountType: "PERCENTAGE", discountValue: 100 })).toMatch(/od 1 do 99/);
        expect(validatePlanDiscount("Prime", 199, { discountType: "FIXED_AMOUNT", discountValue: 199 })).toMatch(/mniejszy niż cena/);
        expect(validatePlanDiscount("Prime", 199, { discountType: "PERCENTAGE", discountValue: 20 })).toBeNull();
        expect(promoLabel({ discountType: "PERCENTAGE", discountValue: 20 })).toBe("−20%");
        expect(promoLabel({ discountType: "FIXED_AMOUNT", discountValue: 49.5 })).toBe("−49,50 zł");
    });
});

describe("kontrakty", () => {
    it("kupon na plan: tylko pierwszy okres, kwota (pełne złote), ograniczony do produktu planu", () => {
        const s = src("app/admin/services/promotions/membership-actions.ts");
        expect(s).toContain('duration: "once"');
        expect(s).toContain("amount_off: couponAmountOff(");
        expect(s).toContain("applies_to: { products: [product] }");
        expect(s).not.toMatch(/duration: "(repeating|forever)"/);
    });
    it("checkout nakłada kupon planu automatycznie, pole na kod tylko poza promocją", () => {
        const s = src("app/(site)/membership/checkout/page.tsx");
        expect(s).toContain("discounts: [{ coupon: promo.item.stripeCouponId }]");
        expect(s).toContain("allow_promotion_codes: true");
    });
    it("panel: checkbox planu + własny rabat (% albo zł) dla każdego, bez presetów; nowa tabela z RLS", () => {
        const ui = src("app/admin/services/promotions/_components/VipPromotions.tsx");
        expect(ui).toContain("Rodzaj rabatu: ${p.name}");
        expect(ui).not.toContain("Tylko najdroższy");
        expect(ui).not.toContain("Ten sam rabat");
        const baseline = src("prisma/migrations/0_baseline/migration.sql");
        expect(baseline).toMatch(/CREATE TABLE "MembershipPromotionPlan"/);
        expect(baseline).toMatch(/pg_tables WHERE schemaname = 'public'[\s\S]*ENABLE ROW LEVEL SECURITY/);
    });
});
