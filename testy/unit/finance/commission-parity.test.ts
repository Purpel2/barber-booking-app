import { describe, it, expect, vi } from "vitest";
import { loadBarberCommissionSummary, toCommissionTx } from "@/lib/finance/commission-ledger";
import { computeBarberCommission } from "@/lib/finance/commissions";

const D = (v: number) => ({ toNumber: () => v, valueOf: () => v }) as never;
const ledger = [
    { id: "t1", number: "T1", createdAt: new Date("2026-10-26T09:00:00Z"), type: "APPOINTMENT", totalAmount: D(110), tipAmount: D(10), items: [{ productId: null, totalPrice: D(80) }, { productId: "p", totalPrice: D(20) }], refundOf: null },
    { id: "t2", number: "T2", createdAt: new Date("2026-10-26T12:00:00Z"), type: "REFUND", totalAmount: D(-50), tipAmount: D(0), items: [], refundOf: { type: "APPOINTMENT", totalAmount: D(100), tipAmount: D(0), items: [{ productId: null, totalPrice: D(100) }] } },
    { id: "t3", number: "T3", createdAt: new Date("2026-10-26T13:00:00Z"), type: "MEMBERSHIP", totalAmount: D(199), tipAmount: D(0), items: [], refundOf: null },
];
const rates = [
    { effectiveFrom: new Date("2026-10-26T10:00:00Z"), serviceCommissionPercent: D(50), productCommissionPercent: D(15) },
    { effectiveFrom: new Date("2026-01-01T00:00:00Z"), serviceCommissionPercent: D(40), productCommissionPercent: D(10) },
];

describe("Prowizje: ten sam wynik w „Mój fotel” i w raporcie", () => {
    it("ten sam wynik co silnik Raportów, ze stawką z chwili transakcji i zwrotem", async () => {
        const client = {
            transaction: { findMany: vi.fn().mockResolvedValue(ledger) },
            barberCommissionRate: { findMany: vi.fn().mockResolvedValue(rates) },
        } as never;
        const start = new Date("2026-10-25T23:00:00Z");
        const end = new Date("2026-10-26T23:00:00Z");

        const summary = await loadBarberCommissionSummary(client, "barber-1", start, end);
        const engine = computeBarberCommission(
            ledger.map((t) => toCommissionTx(t as never)),
            rates.map((r) => ({ effectiveFrom: r.effectiveFrom, servicePercent: Number(r.serviceCommissionPercent), productPercent: Number(r.productCommissionPercent) }))
        );

        const { rates: dayRates, ...rest } = summary;
        expect(rest).toEqual(engine);
        expect(summary.serviceCommission).toBe(7);
        expect(summary.productCommission).toBe(2);
        expect(summary.refundsDeducted).toBe(50);
        expect(summary.tipsTotal).toBe(10);
        expect(summary.totalPayout).toBe(19);
        expect(dayRates).toEqual({ servicePercent: 50, productPercent: 15 });
        expect((client as { transaction: { findMany: ReturnType<typeof vi.fn> } }).transaction.findMany).toHaveBeenCalledWith(
            expect.objectContaining({ where: { barberId: "barber-1", createdAt: { gte: start, lt: end } } })
        );
    });
});
