import { describe, it, expect } from "vitest";
import { computeBarberCommission, rateAt, splitNet, type CommissionTx } from "@/lib/finance/commissions";

const d = (iso: string) => new Date(iso);
const tx = (p: Partial<CommissionTx>): CommissionTx => ({ id: "t", number: "N", createdAt: d("2026-11-10T10:00:00Z"), type: "APPOINTMENT", totalAmount: 0, tipAmount: 0, items: [], ...p });

describe("Prowizje z księgi", () => {
    it("rabat dzielony proporcjonalnie, napiwek poza podstawą", () => {
        expect(splitNet({ type: "APPOINTMENT", totalAmount: 145, tipAmount: 10, items: [{ isProduct: false, totalPrice: 100 }, { isProduct: true, totalPrice: 50 }] })).toEqual({ service: 90, product: 45 });
    });

    it("zwrot pomniejsza podstawę w proporcji oryginału; dopłata do wizyty online = produkty", () => {
        const orig = { type: "APPOINTMENT" as const, totalAmount: 160, tipAmount: 0, items: [{ isProduct: false, totalPrice: 120 }, { isProduct: true, totalPrice: 40 }] };
        const s = computeBarberCommission(
            [
                tx({ id: "a", totalAmount: 160, items: orig.items }),
                tx({ id: "b", type: "PRODUCT_SALE", totalAmount: 30, items: [] }),
                tx({ id: "c", type: "REFUND", totalAmount: -80, refundOf: orig }),
            ],
            []
        );
        expect(s.serviceRevenue).toBe(60);
        expect(s.productRevenue).toBe(50);
        expect(s.refundsDeducted).toBe(80);
        expect(s.serviceCommission).toBe(24);
        expect(s.productCommission).toBe(5);
    });

    it("stawka obowiązująca w dniu transakcji", () => {
        const rates = [
            { effectiveFrom: d("2026-01-01T00:00:00Z"), servicePercent: 40, productPercent: 10 },
            { effectiveFrom: d("2026-11-15T00:00:00Z"), servicePercent: 50, productPercent: 15 },
        ];
        expect(rateAt(rates, d("2026-11-10T00:00:00Z")).servicePercent).toBe(40);
        expect(rateAt(rates, d("2026-11-20T00:00:00Z")).servicePercent).toBe(50);
        expect(rateAt([], d("2026-11-20T00:00:00Z"))).toEqual({ servicePercent: 40, productPercent: 10 });
    });

    it("Klub VIP nie generuje prowizji", () => {
        expect(computeBarberCommission([tx({ type: "MEMBERSHIP", totalAmount: 149 })], []).totalPayout).toBe(0);
    });
});
