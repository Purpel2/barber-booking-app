import { describe, it, expect, vi, beforeEach } from "vitest";
import { priceForPromoItem, validatePromoItem, findPromotionCollisions } from "@/lib/promotions-shared";
import { calculateServicePrice, type ActivePromoItem } from "@/lib/promotions";
import { quoteBooking } from "@/lib/pricing/booking-quote";
import { saveItemsPromotionAction } from "@/app/admin/services/promotions/actions";
import { prisma } from "@/lib/prisma";
import * as permissions from "@/lib/auth/permissions";

vi.mock("@/lib/prisma", () => {
    const tx = {
        promotion: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn() },
        promotionItem: { deleteMany: vi.fn() },
    };
    return {
        prisma: {
            service: { findMany: vi.fn() },
            promotion: { findMany: vi.fn() },
            $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
            __tx: tx,
        },
    };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: vi.fn() }));

const tx = (prisma as unknown as { __tx: { promotion: Record<string, ReturnType<typeof vi.fn>>; promotionItem: Record<string, ReturnType<typeof vi.fn>> } }).__tx;

const tueAt = (hhmm: string) => new Date(`2026-11-24T${hhmm}:00+01:00`);
const haircut = { id: "s-cut", name: "Strzyżenie", category: "HAIR", price: 100, duration: 45, bufferTime: 15 };
const beard = { id: "s-beard", name: "Broda", category: "BEARD", price: 50, duration: 20, bufferTime: 10 };
const promoWindow = { startDate: new Date("2026-11-01T00:00:00+01:00"), endDate: new Date("2026-12-31T23:59:59+01:00") };

const itemsPromo = (over: Partial<ActivePromoItem> = {}): ActivePromoItem => ({
    id: "p-items",
    name: "Ceny grudnia",
    discountType: "PERCENTAGE",
    discountValue: 0,
    targetType: "ITEMS",
    ...promoWindow,
    items: [
        { serviceId: "s-cut", pricingMode: "FIXED_PRICE", value: 79 },
        { serviceId: "s-beard", pricingMode: "PERCENT_OFF", value: 30 },
    ],
    ...over,
});

describe("cena pozycji promocji", () => {
    it("trzy tryby, nigdy poniżej zera", () => {
        expect(priceForPromoItem({ pricingMode: "FIXED_PRICE", value: 79 }, 100)).toBe(79);
        expect(priceForPromoItem({ pricingMode: "AMOUNT_OFF", value: 15 }, 100)).toBe(85);
        expect(priceForPromoItem({ pricingMode: "PERCENT_OFF", value: 25 }, 90)).toBe(67);
        expect(priceForPromoItem({ pricingMode: "AMOUNT_OFF", value: 500 }, 100)).toBe(0);
    });

    it("walidacja: cena > 0, poniżej bazowej, ostrzeżenie powyżej 50%", () => {
        expect(validatePromoItem({ pricingMode: "FIXED_PRICE", value: 100 }, 100)).toHaveProperty("error");
        expect(validatePromoItem({ pricingMode: "AMOUNT_OFF", value: 100 }, 100)).toHaveProperty("error");
        expect(validatePromoItem({ pricingMode: "PERCENT_OFF", value: 100 }, 100)).toHaveProperty("error");
        expect(validatePromoItem({ pricingMode: "PERCENT_OFF", value: 0 }, 100)).toHaveProperty("error");
        expect(validatePromoItem({ pricingMode: "FIXED_PRICE", value: 79 }, 100)).toMatchObject({ price: 79, percentOff: 21 });
        const deep = validatePromoItem({ pricingMode: "PERCENT_OFF", value: 60 }, 100);
        expect(deep).toMatchObject({ price: 40 });
        expect("warning" in deep && deep.warning).toBeTruthy();
    });
});

describe("wycena z promocją ITEMS", () => {
    it("dotyczy tylko wybranych usług", () => {
        const promos = [itemsPromo({ items: [{ serviceId: "s-cut", pricingMode: "FIXED_PRICE", value: 79 }] })];
        expect(calculateServicePrice(haircut, promos).discountedPrice).toBe(79);
        expect(calculateServicePrice(beard, promos).discountedPrice).toBeUndefined();
    });

    it("bez łączenia: przy nakładaniu wygrywa niższa cena", () => {
        const allMinus10: ActivePromoItem = { id: "p-all", name: "-10%", discountType: "PERCENTAGE", discountValue: 10, targetType: "ALL_SERVICES", ...promoWindow };
        const res = calculateServicePrice(haircut, [allMinus10, itemsPromo()]);
        expect(res).toMatchObject({ discountedPrice: 79, promotionId: "p-items", promoBadge: "-21 zł" });
        const bigger: ActivePromoItem = { ...allMinus10, id: "p-big", discountValue: 40 };
        expect(calculateServicePrice(haircut, [bigger, itemsPromo()])).toMatchObject({ discountedPrice: 60, promotionId: "p-big" });
    });

    it("cena stała wyższa niż stawka barbera nie podnosi ceny", () => {
        const quote = quoteBooking({ services: [{ ...haircut, override: { customPrice: 70 } }], promotions: [itemsPromo()], startTime: tueAt("10:00") });
        expect(quote.lines[0]).toMatchObject({ finalPrice: 70, promotionId: null });
    });

    it("okno godzin: [start, end), poza nim cena katalogowa", () => {
        const promos = [itemsPromo({ daysOfWeek: [2], startMinute: 600, endMinute: 720 })];
        const at = (t: string) => quoteBooking({ services: [haircut], promotions: promos, startTime: tueAt(t) }).totalPrice;
        expect(at("09:59")).toBe(100);
        expect(at("10:00")).toBe(79);
        expect(at("11:59")).toBe(79);
        expect(at("12:00")).toBe(100);
    });

    it("cennik bez kontekstu: okno pokazuje się jako oferta warunkowa", () => {
        const res = calculateServicePrice(haircut, [itemsPromo({ daysOfWeek: [2], startMinute: 600, endMinute: 720 })]);
        expect(res.discountedPrice).toBeUndefined();
        expect(res.offPeakOffers?.[0]).toMatch(/^79 zł/);
    });

    it("VIP: pakiet pokrywa usługę główną (bez promocji), dodatek płatny wg cennika z promocją", () => {
        const quote = quoteBooking({ services: [haircut, { ...beard, isAddon: true }], promotions: [itemsPromo()], startTime: tueAt("10:00"), vipFreeVisit: true });
        expect(quote.vipCoveredServiceId).toBe("s-cut");
        expect(quote.lines[0]).toMatchObject({ serviceId: "s-cut", finalPrice: 0, promotionId: null, discountAmount: 0 });
        expect(quote.lines[1]).toMatchObject({ serviceId: "s-beard", finalPrice: 35, promotionId: "p-items" });
        expect(quote.totalPrice).toBe(35);
    });

    it("zestaw: strzyżenie 79 + broda -30% = 114", () => {
        expect(quoteBooking({ services: [haircut, beard], promotions: [itemsPromo()], startTime: tueAt("10:00") }).totalPrice).toBe(114);
    });
});

describe("kolizje w kreatorze", () => {
    const services = [
        { id: "s-cut", name: "Strzyżenie", category: "HAIR" },
        { id: "s-beard", name: "Broda", category: "BEARD" },
    ];
    const base = { isActive: true, startDate: "2026-12-01T00:00:00.000Z", endDate: "2026-12-14T22:59:59.999Z" };

    it("wykrywa nakładające się promocje każdego typu, pomija edytowaną i wyłączone", () => {
        const promos = [
            { ...base, id: "a", name: "Cały salon", targetType: "ALL_SERVICES" },
            { ...base, id: "b", name: "Broda", targetType: "CATEGORY", targetId: "BEARD" },
            { ...base, id: "c", name: "Pozycje", targetType: "ITEMS", items: [{ serviceId: "s-cut" }] },
            { ...base, id: "d", name: "Wyłączona", targetType: "ALL_SERVICES", isActive: false },
            { ...base, id: "self", name: "Ja", targetType: "ITEMS", items: [{ serviceId: "s-cut" }] },
        ];
        const res = findPromotionCollisions({ id: "self", startDate: "2026-12-10", endDate: "2026-12-20", serviceIds: ["s-cut", "s-beard"] }, promos, services);
        expect(res.map((r) => `${r.serviceName}:${r.promotionName}`).sort()).toEqual(
            ["Broda:Broda", "Broda:Cały salon", "Strzyżenie:Cały salon", "Strzyżenie:Pozycje"].sort()
        );
    });

    it("brak kolizji poza zakresem dat", () => {
        const promos = [{ ...base, id: "a", name: "Cały salon", targetType: "ALL_SERVICES" }];
        expect(findPromotionCollisions({ startDate: "2026-12-20", endDate: "2026-12-31", serviceIds: ["s-cut"] }, promos, services)).toEqual([]);
    });
});

describe("saveItemsPromotionAction", () => {
    const input = { name: "Ceny grudnia", startDate: "2026-12-01", endDate: "2026-12-14", items: [{ serviceId: "s-cut", pricingMode: "FIXED_PRICE" as const, value: 79 }] };
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(permissions, "assertPermission").mockResolvedValue({ id: "admin-1", role: "ADMIN" } as never);
        vi.mocked(prisma.service.findMany).mockResolvedValue([{ id: "s-cut", name: "Strzyżenie", price: 100 }] as never);
    });

    it("tworzy promocję ITEMS z pozycjami (wartości rabatu ogólnego = 0)", async () => {
        tx.promotion.create.mockResolvedValue({ id: "p1" });
        const res = await saveItemsPromotionAction(input);
        expect(res).toMatchObject({ success: true, promotionId: "p1", warnings: [] });
        const arg = tx.promotion.create.mock.calls[0][0];
        expect(arg.data).toMatchObject({ targetType: "ITEMS", discountValue: 0, isActive: true, items: { create: [{ serviceId: "s-cut", pricingMode: "FIXED_PRICE", value: 79 }] } });
    });

    it("odrzuca cenę nie niższą od bazowej bez zapisu", async () => {
        const res = await saveItemsPromotionAction({ ...input, items: [{ serviceId: "s-cut", pricingMode: "FIXED_PRICE", value: 120 }] });
        expect(res.error).toMatch(/^Strzyżenie:/);
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("zwraca ostrzeżenie przy rabacie powyżej 50%", async () => {
        tx.promotion.create.mockResolvedValue({ id: "p1" });
        const res = await saveItemsPromotionAction({ ...input, items: [{ serviceId: "s-cut", pricingMode: "PERCENT_OFF", value: 60 }] });
        expect(res.warnings).toHaveLength(1);
    });

    it("walidacja: puste pozycje, odwrócone daty, okno godzin", async () => {
        expect((await saveItemsPromotionAction({ ...input, items: [] })).error).toBeTruthy();
        expect((await saveItemsPromotionAction({ ...input, startDate: "2026-12-20" })).error).toBeTruthy();
        expect((await saveItemsPromotionAction({ ...input, startMinute: 720, endMinute: 600 })).error).toBeTruthy();
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("edycja podmienia pozycje; zwykłej promocji nie da się edytować kreatorem", async () => {
        tx.promotion.findUnique.mockResolvedValueOnce({ targetType: "ITEMS" });
        tx.promotion.update.mockResolvedValue({ id: "p1" });
        expect((await saveItemsPromotionAction(input, "p1")).success).toBe(true);
        expect(tx.promotionItem.deleteMany).toHaveBeenCalledWith({ where: { promotionId: "p1" } });

        tx.promotion.findUnique.mockResolvedValueOnce({ targetType: "ALL_SERVICES" });
        expect((await saveItemsPromotionAction(input, "p2")).error).toBe("Tę promocję edytuje się w zwykłym formularzu.");
    });
});
