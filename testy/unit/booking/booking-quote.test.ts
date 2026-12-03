import { describe, it, expect } from "vitest";
import { quoteBooking, validateAddonSelection, computeBookingDuration } from "@/lib/pricing/booking-quote";
import { calculateServicePrice, describeOffPeakWindow, promotionAppliesAt, type ActivePromoItem } from "@/lib/promotions";
import { computeCheckoutTotals } from "@/lib/finance/checkout-totals";

const tueAt = (hhmm: string) => new Date(`2026-11-24T${hhmm}:00+01:00`);

const offPeak: ActivePromoItem = {
    id: "promo-morning",
    name: "Poranki -20%",
    discountType: "PERCENTAGE",
    discountValue: 20,
    targetType: "ALL_SERVICES",
    startDate: new Date("2026-11-01T00:00:00+01:00"),
    endDate: new Date("2026-12-31T23:59:59+01:00"),
    daysOfWeek: [2, 3],
    startMinute: null,
    endMinute: 720,
};

const haircut = { id: "s-cut", name: "Strzyżenie", category: "HAIR", price: 100, duration: 45, bufferTime: 15 };
const beard = { id: "s-beard", name: "Broda", category: "BEARD", price: 50, duration: 20, bufferTime: 10 };

describe("Wycena wizyty — jedna kolejność dla wszystkich kanałów", () => {
    it("1. stawka barbera → 2. promocja liczona od stawki barbera (off-peak wg startu wizyty)", () => {
        const quote = quoteBooking({
            services: [{ ...haircut, override: { customPrice: 120 } }],
            promotions: [offPeak],
            startTime: tueAt("10:00"),
        });
        expect(quote.lines[0]).toMatchObject({ listPrice: 120, discountAmount: 24, finalPrice: 96, promotionId: "promo-morning" });
        expect(quote.totalPrice).toBe(96);
    });

    it("off-peak nie działa po 12:00 ani w czwartek", () => {
        const afternoon = quoteBooking({ services: [haircut], promotions: [offPeak], startTime: tueAt("12:00") });
        expect(afternoon.lines[0].promotionId).toBeNull();
        expect(afternoon.totalPrice).toBe(100);

        const thursday = quoteBooking({ services: [haircut], promotions: [offPeak], startTime: new Date("2026-11-26T09:00:00+01:00") });
        expect(thursday.totalPrice).toBe(100);
    });

    it("3. darmowa wizyta VIP zeruje cenę i nie przypisuje promocji", () => {
        const quote = quoteBooking({ services: [haircut], promotions: [offPeak], startTime: tueAt("09:00"), vipFreeVisit: true });
        expect(quote.totalPrice).toBe(0);
        expect(quote.lines[0]).toMatchObject({ listPrice: 100, promotionId: null, discountAmount: 0 });
    });

    it("czas: suma usług + jeden (najdłuższy) bufor", () => {
        const quote = quoteBooking({ services: [haircut, beard], promotions: [], startTime: tueAt("14:00") });
        expect(quote.totalDuration).toBe(65);
        expect(quote.bufferMinutes).toBe(15);
        expect(quote.blockMinutes).toBe(80);
        expect(computeBookingDuration([{ duration: 30, bufferTime: 0 }])).toEqual({ totalDuration: 30, bufferMinutes: 0, blockMinutes: 30 });
    });

    it("promocja przyszła (okno dat) działa dla wizyty w oknie, nie dla wizyty przed startem", () => {
        const december: ActivePromoItem = { ...offPeak, id: "dec", daysOfWeek: [], endMinute: null, startDate: new Date("2026-12-01T00:00:00+01:00") };
        expect(promotionAppliesAt(december, { at: tueAt("10:00"), dayOfWeek: 2, minute: 600 })).toBe(false);
        expect(promotionAppliesAt(december, { at: new Date("2026-12-02T10:00:00+01:00"), dayOfWeek: 3, minute: 600 })).toBe(true);
    });

    it("cennik bez kontekstu czasu: off-peak jako warunek, nie jako cena", () => {
        const display = calculateServicePrice(haircut, [offPeak]);
        expect(display.discountedPrice).toBeUndefined();
        expect(display.offPeakOffers).toEqual(["-20% wt, śr · przed 12:00"]);
        expect(describeOffPeakWindow({ daysOfWeek: [], startMinute: 600, endMinute: 720 })).toBe("10:00–12:00");
    });

    it("rabat kwotowy nie schodzi poniżej zera", () => {
        const fixed: ActivePromoItem = { ...offPeak, id: "fixed", discountType: "FIXED_AMOUNT", discountValue: 500, daysOfWeek: [], endMinute: null };
        const q = quoteBooking({ services: [beard], promotions: [fixed], startTime: tueAt("15:00") });
        expect(q.lines[0].finalPrice).toBe(0);
        expect(q.lines[0].discountAmount).toBe(50);
    });
});

describe("Dodatki (usługi dodatkowe)", () => {
    const main = { id: "m", name: "Strzyżenie", isAddon: false, addonFor: [] };
    const addon = { id: "a", name: "Mycie głowy", isAddon: true, addonFor: [{ id: "m" }] };
    it("dodatek tylko z pasującą usługą główną", () => {
        expect(validateAddonSelection([main, addon])).toBeNull();
        expect(validateAddonSelection([addon])).toMatch(/usługą główną/);
        expect(validateAddonSelection([{ ...main, id: "x" }, addon])).toMatch(/dodatek/);
    });
});

describe("Kasa: tylko usługi i napiwek, rabat ręczny od usług", () => {
    it("ręczne 10% od usług, napiwek doliczany po rabacie", () => {
        const t = computeCheckoutTotals({ servicesSubtotal: 150, manual: { type: "PERCENTAGE", value: 10 }, tip: 10 });
        expect(t.manualDiscount).toBe(15);
        expect(t.discountAmount).toBe(15);
        expect(t.total).toBe(145);
    });
});
