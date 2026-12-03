import { describe, it, expect } from "vitest";
import {
    normalizePaymentLines,
    resolveSinglePaymentType,
    paymentLinesCreateInput,
    sumPaymentsByMethod,
    getRefundState,
    singlePaymentLinesCreateInput,
} from "@/lib/finance/ledger";

describe("Księga: płatności dzielone i zwroty", () => {
    describe("normalizePaymentLines", () => {
        it("akceptuje split gotówka + karta, gdy suma == kwota", () => {
            const res = normalizePaymentLines(
                [
                    { method: "CASH", amount: 50 },
                    { method: "CARD", amount: 70.5 },
                ],
                120.5
            );
            expect(res).toEqual({
                ok: true,
                lines: [
                    { method: "CASH", amount: 50 },
                    { method: "CARD", amount: 70.5 },
                ],
            });
        });

        it("scala powtórzone metody i pomija linie zerowe", () => {
            const res = normalizePaymentLines(
                [
                    { method: "CARD", amount: 30 },
                    { method: "CARD", amount: 20 },
                    { method: "BLIK", amount: 0 },
                ],
                50
            );
            expect(res).toEqual({ ok: true, lines: [{ method: "CARD", amount: 50 }] });
        });

        it("toleruje błąd zmiennoprzecinkowy do 1 grosza", () => {
            const res = normalizePaymentLines(
                [
                    { method: "CASH", amount: 0.1 },
                    { method: "CARD", amount: 0.2 },
                ],
                0.3
            );
            expect(res.ok).toBe(true);
        });

        it("odrzuca sumę różną od kwoty do zapłaty", () => {
            const res = normalizePaymentLines([{ method: "CASH", amount: 100 }], 120);
            expect(res.ok).toBe(false);
            if (!res.ok) expect(res.error).toContain("musi być równa");
        });

        it("odrzuca kwoty ujemne i nieznane metody", () => {
            expect(normalizePaymentLines([{ method: "CASH", amount: -10 }], 0).ok).toBe(false);
            expect(
                normalizePaymentLines([{ method: "VOUCHER" as never, amount: 10 }], 10).ok
            ).toBe(false);
        });

        it("dla kwoty 0 (np. darmowa wizyta VIP) zwraca pustą listę linii", () => {
            expect(normalizePaymentLines([{ method: "CASH", amount: 0 }], 0)).toEqual({ ok: true, lines: [] });
        });
    });

    it("resolveSinglePaymentType: jedna linia → metoda, split → null", () => {
        expect(resolveSinglePaymentType([{ method: "BLIK", amount: 10 }])).toBe("BLIK");
        expect(
            resolveSinglePaymentType([
                { method: "CASH", amount: 5 },
                { method: "CARD", amount: 5 },
            ])
        ).toBeNull();
    });

    it("paymentLinesCreateInput z sign = -1 tworzy linie ujemne (zwrot)", () => {
        expect(paymentLinesCreateInput([{ method: "CASH", amount: 30 }], -1)).toEqual([{ method: "CASH", amount: -30 }]);
    });

    it("singlePaymentLinesCreateInput pomija zerowe kwoty", () => {
        expect(singlePaymentLinesCreateInput("CARD", 0)).toEqual([]);
        expect(singlePaymentLinesCreateInput("CARD", 99.999)).toEqual([{ method: "CARD", amount: 100 }]);
    });

    it("sumPaymentsByMethod: zwroty gotówkowe pomniejszają kasę", () => {
        expect(
            sumPaymentsByMethod([
                { method: "CASH", amount: 100 },
                { method: "CARD", amount: 80 },
                { method: "CASH", amount: -30 },
                { method: "BLIK", amount: 15 },
            ])
        ).toEqual({ cash: 70, card: 80, blik: 15 });
    });

    describe("getRefundState", () => {
        it("NONE / PARTIAL / FULL na podstawie ujemnych wpisów REFUND", () => {
            expect(getRefundState(100, [])).toEqual({ state: "NONE", refunded: 0, remaining: 100 });
            expect(getRefundState(100, [-30])).toEqual({ state: "PARTIAL", refunded: 30, remaining: 70 });
            expect(getRefundState(100, [-30, -70])).toEqual({ state: "FULL", refunded: 100, remaining: 0 });
        });
    });
});
