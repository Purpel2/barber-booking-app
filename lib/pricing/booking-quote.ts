import { pickCoveredLine } from "@/lib/membership/vip-benefit";
import type { ServiceCategory } from "@prisma/client";
import { calculateServicePrice, type ActivePromoItem } from "@/lib/promotions";
import { getMinutesFromDate } from "@/lib/time-utils";
import { toWarsawDayKey } from "@/lib/db/locks";
import { discountAmountFor, distributeDiscount, type DiscountCodeType } from "@/lib/discount-codes/core";

export interface QuoteServiceInput {
    id: string;
    name: string;
    category: ServiceCategory | string;
    price: number | { toNumber?: () => number };
    duration: number;
    bufferTime?: number | null;
    isAddon?: boolean;
    isVipRefresh?: boolean;
    vipExcluded?: boolean;
    override?: {
        customPrice?: number | { toNumber?: () => number } | null;
        customDuration?: number | null;
        customBuffer?: number | null;
    } | null;
}

export interface QuoteLine {
    serviceId: string;
    name: string;
    listPrice: number;
    discountAmount: number;
    promotionId: string | null;
    promotionName: string | null;
    finalPrice: number;
    duration: number;
    bufferTime: number;
}

export interface BookingQuote {
    lines: QuoteLine[];
    totalPrice: number;
    totalDiscount: number;
    totalDuration: number;
    bufferMinutes: number;
    blockMinutes: number;
    vipFreeVisit: boolean;
    vipCoveredServiceId: string | null;
}

const toNum = (v: number | { toNumber?: () => number } | null | undefined): number | null => {
    if (v == null) return null;
    if (typeof v === "number") return v;
    return typeof v.toNumber === "function" ? v.toNumber() : Number(v);
};
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Łączny czas wizyty: suma czasów + jeden (najdłuższy) bufor. */
export function computeBookingDuration(items: { duration: number; bufferTime: number }[]): {
    totalDuration: number;
    bufferMinutes: number;
    blockMinutes: number;
} {
    const totalDuration = items.reduce((acc, s) => acc + s.duration, 0);
    const bufferMinutes = items.reduce((acc, s) => Math.max(acc, s.bufferTime), 0);
    return { totalDuration, bufferMinutes, blockMinutes: totalDuration + bufferMinutes };
}

/** Wycena wizyty: stawka barbera → promocja (wg startu wizyty) → korzyść VIP. */
export function quoteBooking(input: {
    services: QuoteServiceInput[];
    promotions: ActivePromoItem[];
    startTime: Date;
    vipFreeVisit?: boolean;
}): BookingQuote {
    const { services, promotions, startTime } = input;
    const vipFreeVisit = Boolean(input.vipFreeVisit);
    const dayKey = toWarsawDayKey(startTime);
    const js = new Date(`${dayKey}T12:00:00Z`).getUTCDay();
    const timeContext = { at: startTime, dayOfWeek: js === 0 ? 7 : js, minute: getMinutesFromDate(startTime) };

    const coveredId = vipFreeVisit
        ? pickCoveredLine(
              services.map((s) => ({ id: s.id, price: toNum(s.override?.customPrice) ?? toNum(s.price) ?? 0, isAddon: Boolean(s.isAddon), isVipRefresh: Boolean(s.isVipRefresh), vipExcluded: Boolean(s.vipExcluded) }))
          )?.id ?? null
        : null;

    const lines: QuoteLine[] = services.map((s) => {
        const listPrice = toNum(s.override?.customPrice) ?? toNum(s.price) ?? 0;
        const duration = s.override?.customDuration ?? s.duration;
        const bufferTime = s.override?.customBuffer ?? s.bufferTime ?? 15;

        const promo = calculateServicePrice({ id: s.id, category: s.category, price: listPrice }, promotions, timeContext);
        const afterPromo = promo.discountedPrice ?? listPrice;

        if (s.id === coveredId) {
            return {
                serviceId: s.id,
                name: s.name,
                listPrice: round2(listPrice),
                discountAmount: 0,
                promotionId: null,
                promotionName: null,
                finalPrice: 0,
                duration,
                bufferTime,
            };
        }

        return {
            serviceId: s.id,
            name: s.name,
            listPrice: round2(listPrice),
            discountAmount: round2(listPrice - afterPromo),
            promotionId: promo.promotionId ?? null,
            promotionName: promo.promoName ?? null,
            finalPrice: round2(afterPromo),
            duration,
            bufferTime,
        };
    });

    const { totalDuration, bufferMinutes, blockMinutes } = computeBookingDuration(lines);
    return {
        lines,
        totalPrice: round2(lines.reduce((acc, l) => acc + l.finalPrice, 0)),
        totalDiscount: round2(lines.reduce((acc, l) => acc + l.discountAmount, 0)),
        totalDuration,
        bufferMinutes,
        blockMinutes,
        vipFreeVisit: vipFreeVisit && coveredId !== null,
        vipCoveredServiceId: coveredId,
    };
}

export interface CodeQuoteResult extends BookingQuote {
    codeDiscount: number;
    replacedPromotionNames: string[];
    promotionsBetter: boolean;
}

/**
 * Kod rabatowy. Zasada „promocje nie łączą się”: na jednej pozycji działa albo promocja,
 * albo kod. Kod obejmuje pozycje bez promocji; dla pozycji z promocją wybierany jest wariant korzystniejszy
 * dla klienta (pełne przeszukanie – koszyk ma kilka pozycji). Pozycja pokryta przez VIP (0 zł) nie bierze udziału.
 * Remis = zostają promocje. Rabat rozkłada się na pozycje (`discountAmount`), więc zapis i Stripe używają tych samych linii.
 */
export function applyDiscountCodeToQuote(
    quote: BookingQuote,
    code: { discountType: DiscountCodeType; value: number }
): CodeQuoteResult {
    const promoIdx = quote.lines.map((l, i) => (l.promotionId && l.finalPrice > 0 ? i : -1)).filter((i) => i >= 0).slice(0, 8);
    let best: { lines: QuoteLine[]; amount: number; total: number; dropped: number[] } | null = null;
    for (let mask = 0; mask < 1 << promoIdx.length; mask++) {
        const dropped = promoIdx.filter((_, b) => mask & (1 << b));
        const reset = quote.lines.map((l, i) =>
            dropped.includes(i) ? { ...l, finalPrice: l.listPrice, discountAmount: 0, promotionId: null, promotionName: null } : l
        );
        const eligible = reset.map((l, i) => l.finalPrice > 0 && (!l.promotionId || dropped.includes(i)));
        const base = reset.reduce((a, l, i) => a + (eligible[i] ? l.finalPrice : 0), 0);
        const amount = discountAmountFor(base, code.discountType, code.value);
        const cut = distributeDiscount(
            reset.map((l, i) => (eligible[i] ? l : { ...l, finalPrice: 0 })),
            amount
        ).map((l, i) => (eligible[i] ? l : reset[i]));
        const total = round2(cut.reduce((a, l) => a + l.finalPrice, 0));
        if (!best || total < best.total - 0.001 || (Math.abs(total - best.total) <= 0.001 && dropped.length < best.dropped.length)) {
            best = { lines: cut, amount, total, dropped };
        }
    }
    const chosen = best!;
    if (chosen.amount <= 0 || chosen.total >= quote.totalPrice) {
        return { ...quote, codeDiscount: 0, replacedPromotionNames: [], promotionsBetter: promoIdx.length > 0 };
    }
    return {
        ...quote,
        lines: chosen.lines,
        totalPrice: chosen.total,
        totalDiscount: round2(chosen.lines.reduce((acc, l) => acc + l.discountAmount, 0)),
        codeDiscount: chosen.amount,
        replacedPromotionNames: Array.from(new Set(chosen.dropped.map((i) => quote.lines[i].promotionName).filter((n): n is string => Boolean(n)))),
        promotionsBetter: false,
    };
}

/** Dane do `ReservationService.create` z linii wyceny. */
export function quoteLinesToReservationServices(lines: QuoteLine[]) {
    return lines.map((l) => ({
        serviceId: l.serviceId,
        priceAtBooking: l.finalPrice,
        listPrice: l.listPrice,
        discountAmount: l.discountAmount,
        promotionId: l.promotionId,
        duration: l.duration,
        bufferTime: l.bufferTime,
    }));
}

/**
 * Walidacja koszyka: dodatek (isAddon) tylko razem z jedną z usług głównych, do których jest przypisany.
 * Zwraca komunikat błędu lub null.
 */
export function validateAddonSelection(
    services: { id: string; name: string; isAddon: boolean; addonFor: { id: string }[] }[]
): string | null {
    const ids = new Set(services.map((s) => s.id));
    const primaries = services.filter((s) => !s.isAddon);
    if (primaries.length === 0 && services.length > 0) {
        return "Usługę dodatkową można zarezerwować tylko razem z usługą główną.";
    }
    for (const addon of services.filter((s) => s.isAddon)) {
        if (addon.addonFor.length > 0 && !addon.addonFor.some((p) => ids.has(p.id))) {
            return `„${addon.name}” to dodatek – wybierz też usługę główną, do której pasuje.`;
        }
    }
    return null;
}
