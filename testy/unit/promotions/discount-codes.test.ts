/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
    db: {
        discountCode: { findUnique: vi.fn() },
        discountCodeRedemption: { count: vi.fn() },
    } as any,
}));
vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("server-only", () => ({}));

import {
    CODE_NOT_FOUND,
    discountAmountFor,
    discountCodeStatus,
    distributeDiscount,
    evaluateDiscountCode,
    generateDiscountCode,
    isValidCodeFormat,
    normalizeDiscountCode,
    validateDiscountCodeInput,
    type DiscountCodeRule,
} from "@/lib/discount-codes/core";
import { checkDiscountCode } from "@/lib/discount-codes/server";
import { applyDiscountCodeToQuote, quoteBooking } from "@/lib/pricing/booking-quote";

const NOW = new Date("2026-12-01T12:00:00Z");
const rule = (over: Partial<DiscountCodeRule> = {}): DiscountCodeRule => ({
    kind: "GENERAL",
    userId: null,
    discountType: "PERCENTAGE",
    value: 20,
    maxUses: 10,
    perUserLimit: 1,
    validFrom: null,
    validUntil: null,
    isActive: true,
    ...over,
});
const ctx = (over: Partial<{ userId: string; usedTotal: number; usedByUser: number }> = {}) => ({ userId: "u1", now: NOW, usedTotal: 0, usedByUser: 0, ...over });

describe("Kody: format i generowanie", () => {
    it("normalizacja: wielkie litery, bez spacji; format 4–32 znaki", () => {
        expect(normalizeDiscountCode("  lato 2027 ")).toBe("LATO2027");
        expect(isValidCodeFormat("AB1")).toBe(false);
        expect(isValidCodeFormat("FC-7KQ2-M9XP")).toBe(true);
        expect(isValidCodeFormat("ZŁOTO")).toBe(false);
    });
    it("losowy kod: grupy po 4, bez mylących znaków, z prefiksem", () => {
        const fixed = (n: number) => Uint32Array.from({ length: n }, (_, i) => i);
        expect(generateDiscountCode("", 8, fixed)).toBe("FC-ABCD-EFGH");
        expect(generateDiscountCode("rocznica!", 8, fixed)).toBe("ROCZNICA-ABCD-EFGH");
        const random = generateDiscountCode();
        expect(isValidCodeFormat(random)).toBe(true);
        expect(random).not.toMatch(/[01OIL]/);
    });
});

describe("Kody: kto i kiedy może użyć", () => {
    it("ogólny: limit łączny i limit na klienta (zabezpieczenie przed wielokrotnym użyciem)", () => {
        expect(evaluateDiscountCode(rule(), ctx())).toEqual({ ok: true });
        expect(evaluateDiscountCode(rule(), ctx({ usedTotal: 10 }))).toMatchObject({ ok: false, error: expect.stringContaining("wyczerpany") });
        expect(evaluateDiscountCode(rule(), ctx({ usedByUser: 1 }))).toMatchObject({ ok: false, error: expect.stringContaining("już przez Ciebie") });
        expect(evaluateDiscountCode(rule({ perUserLimit: 3, maxUses: null }), ctx({ usedByUser: 2, usedTotal: 999 }))).toEqual({ ok: true });
    });
    it("dedykowany: cudzy kod wygląda jak nieistniejący", () => {
        const personal = rule({ kind: "PERSONAL", userId: "u2", maxUses: 1 });
        expect(evaluateDiscountCode(personal, ctx())).toEqual({ ok: false, error: CODE_NOT_FOUND });
        expect(evaluateDiscountCode(personal, ctx({ userId: "u2" }))).toEqual({ ok: true });
        expect(evaluateDiscountCode(null, ctx())).toEqual({ ok: false, error: CODE_NOT_FOUND });
    });
    it("ważność i wyłączenie", () => {
        expect(evaluateDiscountCode(rule({ isActive: false }), ctx())).toMatchObject({ ok: false });
        expect(evaluateDiscountCode(rule({ validFrom: new Date("2026-12-02") }), ctx())).toMatchObject({ error: expect.stringContaining("jeszcze") });
        expect(evaluateDiscountCode(rule({ validUntil: new Date("2026-11-30") }), ctx())).toMatchObject({ error: expect.stringContaining("wygasł") });
    });
    it("serwer liczy tylko użycia w nieanulowanych wizytach", async () => {
        h.db.discountCode.findUnique.mockResolvedValue({ id: "c1", code: "LATO2027", ...rule(), value: 20 });
        h.db.discountCodeRedemption.count.mockResolvedValueOnce(3).mockResolvedValueOnce(0);
        const res = await checkDiscountCode(" lato2027 ", "u1", h.db, NOW);
        expect(res).toMatchObject({ ok: true, code: { id: "c1", code: "LATO2027" } });
        expect(h.db.discountCode.findUnique).toHaveBeenCalledWith({ where: { code: "LATO2027" } });
        expect(h.db.discountCodeRedemption.count).toHaveBeenCalledWith({ where: { codeId: "c1", reservation: { status: { not: "CANCELLED" } } } });
        expect(h.db.discountCodeRedemption.count).toHaveBeenCalledWith({ where: { codeId: "c1", userId: "u1", reservation: { status: { not: "CANCELLED" } } } });
    });
    beforeEach(() => vi.clearAllMocks());
});

describe("Kody: wycena", () => {
    it("procent i kwota, nie więcej niż cena", () => {
        expect(discountAmountFor(130, "PERCENTAGE", 15)).toBe(19.5);
        expect(discountAmountFor(30, "FIXED_AMOUNT", 50)).toBe(30);
        expect(discountAmountFor(0, "PERCENTAGE", 50)).toBe(0);
        expect(discountAmountFor(80, "PERCENTAGE", 150)).toBe(80);
    });
    it("rozkład na pozycje: proporcjonalnie, grosze na najdroższą, pozycja 0 zł (VIP) bez zmian", () => {
        const lines = [
            { finalPrice: 0, discountAmount: 0 },
            { finalPrice: 90, discountAmount: 10 },
            { finalPrice: 40, discountAmount: 0 },
        ];
        const out = distributeDiscount(lines, 20);
        expect(out[0]).toEqual(lines[0]);
        expect(out[1].finalPrice + out[2].finalPrice).toBeCloseTo(110, 2);
        expect(out[1]).toEqual({ finalPrice: 76.15, discountAmount: 23.85 });
        expect(out[2]).toEqual({ finalPrice: 33.85, discountAmount: 6.15 });
    });
    it("kod po promocji i po VIP: obniża tylko płatne dodatki", () => {
        const base = quoteBooking({
            services: [
                { id: "cut", name: "Strzyżenie", category: "HAIR", price: 90, duration: 45, bufferTime: 15 },
                { id: "beard", name: "Broda", category: "BEARD", price: 40, duration: 20, bufferTime: 10, isAddon: true },
            ],
            promotions: [],
            startTime: new Date("2026-12-02T10:00:00+01:00"),
            vipFreeVisit: true,
        });
        const q = applyDiscountCodeToQuote(base, { discountType: "PERCENTAGE", value: 50 });
        expect(q.codeDiscount).toBe(20);
        expect(q.totalPrice).toBe(20);
        expect(q.lines.map((l) => l.finalPrice)).toEqual([0, 20]);
        expect(q.lines[1].discountAmount).toBe(20);
        const full = applyDiscountCodeToQuote(base, { discountType: "PERCENTAGE", value: 100 });
        expect(full.totalPrice).toBe(0);
    });
});

describe("Kody: panel", () => {
    const form = { code: "LATO2027", discountType: "PERCENTAGE" as const, value: 10, maxUses: 50, perUserLimit: 1, validFrom: null, validUntil: null, kind: "GENERAL" as const, userId: null };
    it("walidacja formularza", () => {
        expect(validateDiscountCodeInput(form)).toBeNull();
        expect(validateDiscountCodeInput({ ...form, value: 120 })).toMatch(/100%/);
        expect(validateDiscountCodeInput({ ...form, maxUses: 0 })).toMatch(/Limit użyć/);
        expect(validateDiscountCodeInput({ ...form, kind: "PERSONAL" })).toMatch(/przypisanego klienta/);
        expect(validateDiscountCodeInput({ ...form, validFrom: new Date("2026-12-10"), validUntil: new Date("2026-12-01") })).toMatch(/po dacie/);
    });
    it("status na liście", () => {
        const c = { isActive: true, validFrom: null, validUntil: null, maxUses: 2, usedCount: 0 };
        expect(discountCodeStatus(c, NOW)).toBe("ACTIVE");
        expect(discountCodeStatus({ ...c, usedCount: 2 }, NOW)).toBe("EXHAUSTED");
        expect(discountCodeStatus({ ...c, validUntil: "2026-11-01T00:00:00Z" }, NOW)).toBe("EXPIRED");
        expect(discountCodeStatus({ ...c, validFrom: "2027-01-01T00:00:00Z" }, NOW)).toBe("SCHEDULED");
        expect(discountCodeStatus({ ...c, isActive: false }, NOW)).toBe("INACTIVE");
    });
});
