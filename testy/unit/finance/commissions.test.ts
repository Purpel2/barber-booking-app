import { describe, it, expect } from "vitest";
import { computeBarberCommission, rateAt, serviceNet, type CommissionTx } from "@/lib/finance/commissions";

const d = (iso: string) => new Date(iso);
const tx = (p: Partial<CommissionTx>): CommissionTx => ({ id: "t", number: "N", createdAt: d("2026-11-10T10:00:00Z"), type: "APPOINTMENT", totalAmount: 0, tipAmount: 0, ...p });

describe("Prowizje z księgi", () => {
    it("napiwek poza podstawą, Klub VIP i napiwki bez podstawy", () => {
        expect(serviceNet({ type: "APPOINTMENT", totalAmount: 145, tipAmount: 10 })).toBe(135);
        expect(serviceNet({ type: "MEMBERSHIP", totalAmount: 149, tipAmount: 0 })).toBe(0);
        expect(serviceNet({ type: "TIP", totalAmount: 20, tipAmount: 20 })).toBe(0);
    });

    it("zwrot pomniejsza podstawę w proporcji oryginału", () => {
        const orig = { type: "APPOINTMENT" as const, totalAmount: 160, tipAmount: 0 };
        const s = computeBarberCommission(
            [
                tx({ id: "a", totalAmount: 160 }),
                tx({ id: "c", type: "REFUND", totalAmount: -80, refundOf: orig }),
            ],
            []
        );
        expect(s.serviceRevenue).toBe(80);
        expect(s.refundsDeducted).toBe(80);
        expect(s.serviceCommission).toBe(32);
        expect(s.netCommission).toBe(32);
    });

    it("stawka obowiązująca w dniu transakcji", () => {
        const rates = [
            { effectiveFrom: d("2026-01-01T00:00:00Z"), servicePercent: 40 },
            { effectiveFrom: d("2026-11-15T00:00:00Z"), servicePercent: 50 },
        ];
        expect(rateAt(rates, d("2026-11-10T00:00:00Z")).servicePercent).toBe(40);
        expect(rateAt(rates, d("2026-11-20T00:00:00Z")).servicePercent).toBe(50);
        expect(rateAt([], d("2026-11-20T00:00:00Z"))).toEqual({ servicePercent: 40 });
    });

    it("Klub VIP nie generuje prowizji", () => {
        expect(computeBarberCommission([tx({ type: "MEMBERSHIP", totalAmount: 149 })], []).totalPayout).toBe(0);
    });
});
