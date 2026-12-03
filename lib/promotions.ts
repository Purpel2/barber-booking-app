import type { PromoTargetType } from "./promotions-shared";
import { prisma } from "@/lib/prisma";
import type { ServiceCategory } from "@prisma/client";
import { SERVICE_PROMO_TARGETS, priceForPromoItem, promotionAppliesAt, isOffPeakPromotion, describeOffPeakWindow, type ActivePromoItem, type PromotionTimeContext, type ServicePriceCalculation } from "./promotions-shared";


export * from "./promotions-shared";

/**
 * Silnik promocji usług — wspólny dla rezerwacji online, rezerwacji z panelu (telefon / walk-in)
 * i prezentacji cennika. Moduł czysty poza `getActiveServicePromotions` (odczyt z bazy).
 */

/**
 * Dopasowanie promocji do usługi. Zwraca cenę ręczną (z JSON `overrides`), gdy promocja ją definiuje.
 */
export function matchPromotionToService(
    promo: ActivePromoItem,
    service: { id: string; category: ServiceCategory | string }
): { matches: boolean; customPrice?: number } {
    if (promo.targetType === "ITEMS") {
        return { matches: Boolean(promo.items?.some((i) => i.serviceId === service.id)) };
    }
    if (promo.targetId && promo.targetId.startsWith("{")) {
        try {
            const parsed = JSON.parse(promo.targetId) as { overrides?: Record<string, number>; serviceIds?: string[] };
            if (parsed.overrides && parsed.overrides[service.id] !== undefined) {
                return { matches: true, customPrice: Number(parsed.overrides[service.id]) };
            }
            if (Array.isArray(parsed.serviceIds) && parsed.serviceIds.includes(service.id)) {
                return { matches: true };
            }
        } catch {
        }
    }

    if (promo.targetType === "ALL_SERVICES") return { matches: true };
    if (promo.targetType === "CATEGORY") return { matches: promo.targetId === service.category };
    if (promo.targetType === "SPECIFIC_SERVICE" && promo.targetId) {
        const ids = promo.targetId.split(",").map((s) => s.trim());
        return { matches: ids.includes(service.id) };
    }
    return { matches: false };
}

/** Rabat (zł) promocji od ceny bazowej; rabat procentowy zaokrąglany do pełnych złotych. */
function discountFor(promo: ActivePromoItem, basePrice: number, customPrice?: number): number {
    if (customPrice !== undefined) return Math.max(0, basePrice - customPrice);
    if (promo.discountType === "PERCENTAGE") return Math.round((basePrice * Number(promo.discountValue)) / 100);
    return Math.min(basePrice, Number(promo.discountValue));
}

/**
 * Najlepsza promocja dla usługi. Bez `timeContext` (prezentacja cennika) liczą się tylko promocje
 * bez ograniczeń off-peak; off-peak trafiają do `offPeakOffers` jako warunek.
 * Z `timeContext` (wycena wizyty) liczą się wszystkie promocje obowiązujące w momencie startu wizyty.
 */
export function calculateServicePrice(
    service: { id: string; category: ServiceCategory | string; price: number },
    promos: ActivePromoItem[],
    timeContext?: PromotionTimeContext
): ServicePriceCalculation {
    const basePrice = Number(service.price);
    let best: { promo: ActivePromoItem; discount: number; customPrice?: number; percentLabel?: number } | null = null;
    const offPeakOffers: string[] = [];

    for (const promo of promos) {
        const matched = matchPromotionToService(promo, service);
        if (!matched.matches) continue;
        const item = promo.targetType === "ITEMS" ? promo.items?.find((i) => i.serviceId === service.id) : undefined;
        const customPrice = item ? priceForPromoItem(item, basePrice) : matched.customPrice;

        if (timeContext) {
            if (!promotionAppliesAt(promo, timeContext)) continue;
        } else if (isOffPeakPromotion(promo)) {
            const value = item
                ? `${customPrice} zł`
                : promo.discountType === "PERCENTAGE"
                  ? `-${promo.discountValue}%`
                  : `-${promo.discountValue} zł`;
            offPeakOffers.push(`${value} ${describeOffPeakWindow(promo)}`.trim());
            continue;
        }

        const discount = discountFor(promo, basePrice, customPrice);
        if (discount > 0 && (!best || discount > best.discount)) {
            best = { promo, discount, customPrice, percentLabel: item?.pricingMode === "PERCENT_OFF" ? item.value : undefined };
        }
    }

    if (!best) {
        return { basePrice, ...(offPeakOffers.length ? { offPeakOffers } : {}) };
    }

    const discountedPrice = best.customPrice !== undefined ? best.customPrice : Math.max(0, basePrice - best.discount);
    return {
        basePrice,
        discountedPrice,
        promoBadge:
            best.percentLabel !== undefined
                ? `-${best.percentLabel}%`
                : best.promo.discountType === "PERCENTAGE" && best.customPrice === undefined
                  ? `-${best.promo.discountValue}%`
                  : `-${best.discount} zł`,
        promoName: best.promo.name,
        promotionId: best.promo.id,
        ...(offPeakOffers.length ? { offPeakOffers } : {}),
    };
}

/**
 * Promocje aktywne dziś (okno dat obejmuje teraz lub zaczyna się w przyszłości — dla wyceny wizyt na
 * przyszłe terminy). Wycena wizyty i tak sprawdza okno dat względem startu wizyty.
 */
export async function getActiveServicePromotions(options: { includeUpcoming?: boolean } = {}): Promise<ActivePromoItem[]> {
    const now = new Date();
    const promos = await prisma.promotion.findMany({
        include: { items: { select: { serviceId: true, pricingMode: true, value: true } } },
        where: {
            isActive: true,
            targetType: { in: [...SERVICE_PROMO_TARGETS] },
            endDate: { gte: now },
            ...(options.includeUpcoming ? {} : { startDate: { lte: now } }),
        },
    });

    return promos.map((p) => ({
        id: p.id,
        name: p.name,
        discountType: p.discountType,
        discountValue: Number(p.discountValue),
        targetType: p.targetType as PromoTargetType,
        targetId: p.targetId,
        startDate: p.startDate,
        endDate: p.endDate,
        daysOfWeek: p.daysOfWeek ?? [],
        startMinute: p.startMinute,
        endMinute: p.endMinute,
        items: p.items.map((i) => ({ serviceId: i.serviceId, pricingMode: i.pricingMode, value: Number(i.value) })),
    }));
}
