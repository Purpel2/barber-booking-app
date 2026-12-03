import { describe, it, expect } from "vitest";
import { applyDiscountCodeToQuote, quoteBooking, type BookingQuote } from "@/lib/pricing/booking-quote";
import { PROMOTIONS_BETTER, previewWithCode } from "@/lib/discount-codes/preview";
import { discountCodeEmailContent } from "@/lib/discount-codes/email";

const line = (id: string, list: number, promo = 0, promoName: string | null = null) => ({
    serviceId: id,
    name: id,
    listPrice: list,
    discountAmount: promo,
    promotionId: promoName ? `p-${id}` : null,
    promotionName: promoName,
    finalPrice: list - promo,
    duration: 30,
    bufferTime: 0,
});
const quoteOf = (lines: ReturnType<typeof line>[]): BookingQuote => ({
    lines,
    totalPrice: lines.reduce((a, l) => a + l.finalPrice, 0),
    totalDiscount: lines.reduce((a, l) => a + l.discountAmount, 0),
    totalDuration: 30 * lines.length,
    bufferMinutes: 0,
    blockMinutes: 30 * lines.length,
    vipFreeVisit: false,
    vipCoveredServiceId: null,
});

describe("Promocje nie łączą się z kodem", () => {
    it("kod obejmuje tylko pozycje bez promocji, gdy promocja jest korzystniejsza", () => {
        const q = applyDiscountCodeToQuote(quoteOf([line("cut", 100, 30, "Happy hours"), line("beard", 40)]), { discountType: "PERCENTAGE", value: 10 });
        expect(q.lines[0]).toMatchObject({ finalPrice: 70, promotionName: "Happy hours" });
        expect(q.lines[1]).toMatchObject({ finalPrice: 36, discountAmount: 4 });
        expect(q).toMatchObject({ totalPrice: 106, codeDiscount: 4, replacedPromotionNames: [], promotionsBetter: false });
    });
    it("kod zastępuje promocję, gdy daje klientowi więcej (na tej samej usłudze nigdy oba)", () => {
        const q = applyDiscountCodeToQuote(quoteOf([line("cut", 100, 10, "Środa -10")]), { discountType: "PERCENTAGE", value: 30 });
        expect(q.lines[0]).toMatchObject({ finalPrice: 70, discountAmount: 30, promotionId: null });
        expect(q).toMatchObject({ totalPrice: 70, codeDiscount: 30, replacedPromotionNames: ["Środa -10"] });
    });
    it("wybór per pozycja: kod zdejmuje słabszą promocję, mocniejsza zostaje", () => {
        const q = applyDiscountCodeToQuote(quoteOf([line("cut", 100, 50, "Mocna"), line("beard", 60, 6, "Słaba")]), { discountType: "PERCENTAGE", value: 25 });
        expect(q.lines[0]).toMatchObject({ finalPrice: 50, promotionName: "Mocna" });
        expect(q.lines[1]).toMatchObject({ finalPrice: 45, promotionId: null });
        expect(q.totalPrice).toBe(95);
        expect(q.replacedPromotionNames).toEqual(["Słaba"]);
    });
    it("promocje lepsze na wszystkich pozycjach — kod nic nie daje, komunikat dla klienta", () => {
        const base = quoteOf([line("cut", 100, 40, "Mocna")]);
        const q = applyDiscountCodeToQuote(base, { discountType: "FIXED_AMOUNT", value: 20 });
        expect(q).toMatchObject({ codeDiscount: 0, totalPrice: 60, promotionsBetter: true });
        const p = previewWithCode(base, { code: "X-1234", discountType: "FIXED_AMOUNT", value: 20 }, null);
        expect(p.fields).toMatchObject({ appliedCode: null, codeError: PROMOTIONS_BETTER });
        expect(p.quote.totalPrice).toBe(60);
    });
    it("remis — zostaje promocja (bez zbędnej zmiany)", () => {
        const q = applyDiscountCodeToQuote(quoteOf([line("cut", 100, 20, "Równa")]), { discountType: "PERCENTAGE", value: 20 });
        expect(q.codeDiscount).toBe(0);
        expect(q.lines[0].promotionName).toBe("Równa");
    });
    it("podgląd: oszczędność netto przy zastąpieniu promocji", () => {
        const p = previewWithCode(quoteOf([line("cut", 100, 10, "Środa -10")]), { code: "LATO-2027", discountType: "PERCENTAGE", value: 30 }, null);
        expect(p.fields).toMatchObject({ appliedCode: "LATO-2027", appliedCodeLabel: "−30%", codeDiscount: 30, codeSavings: 20, replacedPromotionNames: ["Środa -10"], codeError: null });
    });
    it("bez promocji (VIP: płatne tylko dodatki)", () => {
        const base = quoteBooking({
            services: [
                { id: "cut", name: "Strzyżenie", category: "HAIR", price: 90, duration: 45, bufferTime: 15 },
                { id: "beard", name: "Broda", category: "BEARD", price: 40, duration: 20, bufferTime: 10, isAddon: true },
            ],
            promotions: [],
            startTime: new Date("2026-12-02T10:00:00+01:00"),
            vipFreeVisit: true,
        });
        expect(applyDiscountCodeToQuote(base, { discountType: "PERCENTAGE", value: 50 }).totalPrice).toBe(20);
    });
});

describe("E-mail z kodem dedykowanym", () => {
    it("zawiera kod, wartość i datę ważności", () => {
        const c = discountCodeEmailContent({
            firstName: "Jan",
            code: "FC-7KQ2-M9XP",
            discountType: "FIXED_AMOUNT",
            value: 20,
            validUntil: new Date("2026-12-31T22:59:00Z"),
            salonName: "Fresh Cut Barbershop",
        });
        expect(c.subject).toBe("Twój kod rabatowy w Fresh Cut Barbershop");
        expect(c.intro).toMatch(/^Jan, przygotowaliśmy/);
        expect(Object.fromEntries(c.rows)).toMatchObject({ Kod: "FC-7KQ2-M9XP", Wartość: "20,00 zł rabatu na wizytę", "Ważny do": "31 grudnia 2026" });
        const pct = discountCodeEmailContent({ firstName: "", code: "A-1234", discountType: "PERCENTAGE", value: 15, validUntil: null, salonName: "X" });
        expect(Object.fromEntries(pct.rows)).toMatchObject({ Wartość: "15% rabatu na wizytę", "Ważny do": "bezterminowo" });
    });
});
