"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { getBarberDayAvailability } from "@/lib/booking/availability";
import { blockMinutesFor } from "@/lib/booking/service-durations";
import { slotTiles, type SlotTile } from "@/lib/booking/slot-states";
import { getSubscriptionBenefitBalance } from "@/lib/membership/subscription-benefits";
import { quoteBooking } from "@/lib/pricing/booking-quote";
import { getActiveServicePromotions } from "@/lib/promotions";
import { parseWarsawTimeToUTC } from "@/lib/calendar";
import { checkDiscountCode } from "@/lib/discount-codes/server";
import { codeMessageForStaff, normalizeDiscountCode } from "@/lib/discount-codes/core";
import { previewWithCode, type CheckedCode, type CodePreviewFields } from "@/lib/discount-codes/preview";
import { consumeRateLimit, rateLimitKey } from "@/lib/security/rate-limit";

export interface ManualBookingSlots {
    isWorking: boolean;
    reason: string | null;
    blockMinutes: number;
    tiles: SlotTile[];
}

/** Wolne godziny barbera w danym dniu dla ręcznej rezerwacji, z długością liczoną z wybranych usług. */
export async function getManualBookingSlotsAction(input: { barberId: string; date: string; serviceIds: string[] }): Promise<ManualBookingSlots | { error: string }> {
    await assertPermission("VIEW_SALON_CALENDAR");
    if (!input.barberId || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { error: "Wybierz barbera i datę." };
    const services = input.serviceIds.length
        ? await prisma.service.findMany({
              where: { id: { in: input.serviceIds } },
              select: {
                  id: true,
                  duration: true,
                  bufferTime: true,
                  barbers: { select: { id: true } },
                  barberOverrides: { where: { barberId: input.barberId }, select: { barberId: true, customDuration: true, customBuffer: true } },
              },
          })
        : [];
    const blockMinutes = services.length ? blockMinutesFor(services, input.barberId) : 30;
    const day = await getBarberDayAvailability(input.barberId, input.date, blockMinutes);
    return { isWorking: day.isWorking, reason: day.reason, blockMinutes, tiles: day.isWorking ? slotTiles(day) : [] };
}

export interface ClientVipBalance {
    planName: string | null;
    fullUsed: number;
    fullTotal: number;
    refreshUsed: number;
    refreshTotal: number;
    canUse: boolean;
}

/** Saldo pakietu VIP klienta (wykorzystane i dostępne wizyty) albo null, gdy klient nie ma aktywnego pakietu. */
export async function getClientVipBalanceAction(userId: string): Promise<ClientVipBalance | null> {
    await assertPermission("VIEW_CUSTOMERS");
    const b = await getSubscriptionBenefitBalance(userId);
    if (!b.hasActiveSubscription) return null;
    return {
        planName: b.planName ?? null,
        fullUsed: b.fullServicesUsed,
        fullTotal: b.fullServicesTotal,
        refreshUsed: b.refreshServicesUsed,
        refreshTotal: b.refreshServicesTotal,
        canUse: b.canUseFreeVisit,
    };
}

export interface ManualQuotePreview extends CodePreviewFields {
    totalPrice: number;
    baseTotalPrice: number;
    promotionNames: string[];
}

const NO_ACCOUNT = "__new_customer__";

/**
 * „Nowa wizyta” w panelu: ta sama wycena co zapis (cennik barbera, promocja w terminie wizyty) i ten sam
 * podgląd kodu rabatowego co online (limity, ważność, „promocje nie łączą się”). Zapis sprawdza kod ponownie pod blokadą.
 */
export async function previewManualQuoteAction(input: {
    barberId: string;
    date: string;
    time: string;
    serviceIds: string[];
    discountCode?: string;
    userId?: string | null;
}): Promise<ManualQuotePreview | { error: string }> {
    const admin = await assertPermission("MANAGE_APPOINTMENTS");
    if (!input.barberId || input.serviceIds.length === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.time)) {
        return { error: "Wybierz barbera, termin i usługi." };
    }
    const services = await prisma.service.findMany({
        where: { id: { in: input.serviceIds }, isActive: true },
        include: { barberOverrides: { where: { barberId: input.barberId }, take: 1 } },
    });
    if (services.length === 0) return { error: "Wybrane usługi są nieaktywne." };
    const base = quoteBooking({
        services: services.map((s) => ({ ...s, override: s.barberOverrides[0] ?? null })),
        promotions: await getActiveServicePromotions({ includeUpcoming: true }),
        startTime: parseWarsawTimeToUTC(input.date, input.time),
    });

    let code: CheckedCode | null = null;
    let codeError: string | null = null;
    if (input.discountCode && normalizeDiscountCode(input.discountCode)) {
        const limit = await consumeRateLimit(rateLimitKey("discount-code-admin", admin.id), 60, 10 * 60_000);
        if (!limit.allowed) codeError = `Zbyt wiele prób. Spróbuj ponownie za ${Math.ceil(limit.retryAfterSeconds / 60)} min.`;
        else {
            const checked = await checkDiscountCode(input.discountCode, input.userId || NO_ACCOUNT);
            if (checked.ok) code = { code: checked.code.code, discountType: checked.code.rule.discountType, value: checked.code.rule.value };
            else codeError = codeMessageForStaff(checked.error);
        }
    }
    const { quote, fields } = previewWithCode(base, code, codeError);
    return {
        ...fields,
        totalPrice: quote.totalPrice,
        baseTotalPrice: base.totalPrice,
        promotionNames: Array.from(new Set(quote.lines.map((l) => l.promotionName).filter((n): n is string => Boolean(n)))),
    };
}
