"use server";

import { getBarberDailySchedule } from "@/lib/staff/schedules";
import { getBlockedRangesForTarget } from "@/lib/calendar/blocked-slots";
import { findBookingConflict } from "@/lib/booking/booking-guard";
import { countBarberDayLoad, getBarberDayAvailability, getClientBookingLeadMinutes, mergeAnyBarberDays, type DayAvailability } from "@/lib/booking/availability";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/utils/supabase/server";
import { revalidatePath } from "next/cache";
import { parseWarsawTimeToUTC } from "@/lib/calendar";
import { expirePendingReservations, getActiveReservationBlockCondition } from "@/lib/reservations/pending-expiration";
import { acquireBarberDayLock, toWarsawDayKey } from "@/lib/db/locks";
import { CHECKOUT_SESSION_TTL_MS, PENDING_PAYMENT_HOLD_MS } from "@/lib/finance/online-payment";
import { getActiveServicePromotions, calculateServicePrice } from "@/lib/promotions";
import { applyDiscountCodeToQuote, quoteBooking, quoteLinesToReservationServices, validateAddonSelection, type BookingQuote } from "@/lib/pricing/booking-quote";
import { PROMOTIONS_BETTER, previewWithCode, type CodePreviewFields } from "@/lib/discount-codes/preview";
import { checkDiscountCode, lockDiscountCode } from "@/lib/discount-codes/server";
import { normalizeDiscountCode } from "@/lib/discount-codes/core";
import { checkRateLimits, clientIp, consumeRateLimit, rateLimitKey } from "@/lib/security/rate-limit";
import { getSalonRules } from "@/lib/salon-rules";
import { checkClientBarberRestriction } from "@/lib/reservations/restrictions";
import { evaluateNoShowState } from "@/lib/reservations/no-show";
import { getSubscriptionBenefitBalance, lockSubscriptionBalance, type SubscriptionBenefitBalance } from "@/lib/membership/subscription-benefits";
import { pickVipCoverage, type VipBenefitType } from "@/lib/membership/vip-benefit";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { addToWaitlist, cancelWaitlistEntry, findActiveWaitlistEntry, settleWaitlistAfterBooking, skipWaitlistOffer } from "@/lib/waitlist";
import { notifyEvent } from "@/lib/notifications/events";
import { validatePhone } from "@/lib/validation/phone";
import { timed, ttlCache } from "@/lib/perf/timing";

/**
 * Funkcja getWarsawMinuteOfDay zwraca liczbę minut od północy w strefie czasowej Warszawy.
 * @param date - Obiekt Date, dla którego ma zostać obliczona liczba minut od północy. Domyślnie używana jest bieżąca data.
 * @return - Liczba minut od północy w strefie czasowej Warszawy.
 */
function getWarsawMinuteOfDay(date: Date): number {
    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: "Europe/Warsaw",
        hour: "numeric",
        minute: "numeric",
        hour12: false,
    });
    const parts = formatter.formatToParts(date);
    const h = Number(parts.find((p) => p.type === "hour")?.value || 0) % 24;
    const m = Number(parts.find((p) => p.type === "minute")?.value || 0);
    return h * 60 + m;
}

/**
 * Funkcja getWarsawDateString zwraca datę w formacie "YYYY-MM-DD" dla strefy czasowej Warszawy.
 * Jest używana do porównywania dat w kontekście rezerwacji i dostępności barbera.
 * @param date - Obiekt Date, dla którego ma zostać zwrócona data w formacie "YYYY-MM-DD". Domyślnie używana jest bieżąca data.
 * @returns - String
 */
function getWarsawDateString(date: Date = new Date()): string {
    const formatter = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Europe/Warsaw",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    });
    return formatter.format(date);
}

/**
 * Pobiera konfigurację rezerwacji dla klienta na podstawie globalnych ustawień salonu (SalonSettings)
 * oraz indywidualnej historii ostrzeżeń No-Show klienta.
 */

/** „1 godz.”, „2 godz.”, „30 min” — do komunikatu o minimalnym wyprzedzeniu. */
function formatLead(minutes: number): string {
    return minutes % 60 === 0 ? `${minutes / 60} godz.` : `${minutes} min`;
}

/**
 * Komunikat dla klienta z błędu zapisu rezerwacji. Nasze własne `throw new Error("…")` (termin zajęty, saldo VIP, kod)
 * są po polsku i idą dalej; błędy Prismy/Postgresa (kod P…, treść z „invocation”, wielolinijkowe) zamieniamy na ogólny.
 */
function userFacingBookingError(err: unknown, fallback: string): string {
    if (!(err instanceof Error)) return fallback;
    const code = (err as { code?: unknown }).code;
    const name = err.constructor?.name ?? "";
    if (name.startsWith("Prisma") || (typeof code === "string" && /^P\d{4}$/.test(code))) return fallback;
    const msg = err.message?.trim() ?? "";
    if (!msg || msg.length > 300 || msg.includes("\n") || /invocation|prisma|postgres|sql|ECONN|timeout/i.test(msg)) return fallback;
    return msg;
}

/**
 * Pobiera konfigurację rezerwacji dla klienta na podstawie globalnych ustawień salonu (SalonSettings)
 * oraz indywidualnej historii ostrzeżeń No-Show klienta.
 * Zwraca obiekt zawierający informacje o dostępności rezerwacji, limitach czasowych, płatnościach online i offline, stanie ostrzeżeń No-Show oraz ewentualnych subskrypcjach VIP.
 * W przypadku wystąpienia błędów podczas pobierania danych, funkcja loguje błąd i zwraca domyślne wartości konfiguracji rezerwacji.
 */
export async function getBookingConfig() {
    try {
        const supabase = await createClient();
        const {
            data: { user: authUser },
        } = await supabase.auth.getUser();

        let userStrikes = 0;
        let isBlocked = false;
        let vipSubscription: {
            planName: string;
            maxFreeVisits: number;
            usedFreeVisits: number;
            remainingFreeVisits: number;
            remainingRefreshes: number;
            refreshTotal: number;
            expiresAt: string;
        } | null = null;

        let account: {
            fullName: string;
            email: string | null;
            phone: string | null;
            phoneValid: boolean;
            marketingEmail: boolean;
            favoriteBarberId: string | null;
        } | null = null;

        if (authUser) {
            const dbUser = await prisma.user.findUnique({
                where: { id: authUser.id },
                select: {
                    noShowCount: true,
                    isBlocked: true,
                    noShowBypass: true,
                    lastNoShowAt: true,
                    fullName: true,
                    email: true,
                    phonePrefix: true,
                    phoneBody: true,
                    marketingEmailConsent: true,
                    favoriteBarberId: true,
                },
            });
            if (dbUser) {
                const phone = validatePhone(dbUser.phonePrefix, dbUser.phoneBody);
                account = {
                    fullName: dbUser.fullName,
                    email: dbUser.email ?? authUser.email ?? null,
                    phone: phone.ok ? `${phone.phonePrefix} ${phone.phoneBody.replace(/(\d{3})(?=\d)/g, "$1 ")}` : null,
                    phoneValid: phone.ok,
                    marketingEmail: dbUser.marketingEmailConsent,
                    favoriteBarberId: dbUser.favoriteBarberId,
                };
                const noShowEval = evaluateNoShowState({
                    noShowCount: dbUser.noShowCount,
                    lastNoShowAt: dbUser.lastNoShowAt,
                    noShowBypass: dbUser.noShowBypass,
                    isBlocked: dbUser.isBlocked,
                });
                userStrikes = noShowEval.effectiveStrikes;
                isBlocked = noShowEval.isBlocked;
            }

            const vipBalance = await getSubscriptionBenefitBalance(authUser.id);
            if (vipBalance.hasActiveSubscription) {
                vipSubscription = {
                    planName: vipBalance.planName || "Pakiet VIP",
                    maxFreeVisits: vipBalance.fullServicesTotal,
                    usedFreeVisits: vipBalance.fullServicesUsed,
                    remainingFreeVisits: vipBalance.fullServicesRemaining,
                    remainingRefreshes: vipBalance.refreshServicesRemaining,
                    refreshTotal: vipBalance.refreshServicesTotal,
                    expiresAt: vipBalance.expiresAt ? vipBalance.expiresAt.toISOString() : "",
                };
            }
        }

        const settings = await prisma.salonSettings.findUnique({
            where: { id: "default" },
        });

        const allowOnline = settings?.allowOnlinePayment ?? true;
        let allowOnSite = settings?.allowOnSitePayment ?? true;

        const enforceOnlineOnStrikes = settings?.enforceOnlineOnStrikes ?? true;
        if (enforceOnlineOnStrikes && userStrikes > 0) {
            allowOnSite = false;
        }

        return {
            success: true,
            bookingHorizonDays: settings?.bookingHorizonDays ?? 30,
            allowOnlinePayment: allowOnline,
            allowOnSitePayment: allowOnSite,
            hasNoShowStrikes: userStrikes > 0,
            userStrikes,
            isBlocked,
            vipSubscription,
            account,
            policy: {
                minCancelHours: settings?.minCancelHours ?? 1,
                noShowFeeAmount: Number(settings?.noShowFeeAmount ?? 0),
                lateCancelFeeAmount: Number(settings?.lateCancelFeeAmount ?? 0),
            },
        };
    } catch (error) {
        console.error("Błąd getBookingConfig:", error);
        return {
            success: true,
            bookingHorizonDays: 30,
            allowOnlinePayment: true,
            allowOnSitePayment: true,
            hasNoShowStrikes: false,
            userStrikes: 0,
            isBlocked: false,
            vipSubscription: null,
            account: null,
            policy: { minCancelHours: 1, noShowFeeAmount: 0, lateCancelFeeAmount: 0 },
        };
    }
}

/**
 * Funkcja getBarbers pobiera listę aktywnych barberów z bazy danych Prisma.
 * Zwraca obiekt zawierający status sukcesu oraz dane barberów w przypadku powodzenia.
 * W przypadku wystąpienia błędów podczas pobierania danych, funkcja loguje błąd i zwraca pustą listę barberów.
 * Funkcja jest używana w kontekście serwera (server-side) i może być wywoływana w komponentach serwera lub w akcjach serwera.
 * W przypadku powodzenia, zwracane dane zawierają identyfikator, nazwę, rolę oraz URL zdjęcia dla każdego barbera.
 * @returns - Obiekt z statusem sukcesu i danymi barberów.
 */
export async function getBarbers() {
    try {
        const barbers = await prisma.barber.findMany({
            where: { isActive: true },
            select: {
                id: true,
                slug: true,
                name: true,
                role: true,
                imageUrl: true,
            },
            orderBy: { name: "asc" },
        });
        return { success: true, data: barbers };
    } catch (err: unknown) {
        console.error("Błąd getBarbers:", err);
        return { success: false, data: [] };
    }
}

/**
 * Funkcja getAllServicesWithBarbers pobiera listę wszystkich usług dostępnych w salonie wraz z przypisanymi barberami z bazy danych Prisma.
 * Zwraca obiekt zawierający status sukcesu oraz dane usług w przypadku powodzenia.
 * W przypadku wystąpienia błędów podczas pobierania danych, funkcja loguje błąd i zwraca pustą listę usług.
 * Funkcja jest używana w kontekście serwera (server-side) i może być wywoływana w komponentach serwera lub w akcjach serwera.
 * W przypadku powodzenia, zwracane dane zawierają identyfikator, nazwę, cenę, kategorię oraz listę przypisanych barberów dla każdej usługi.
 * @returns - Obiekt z statusem sukcesu i danymi usług.
 * @remarks - Funkcja korzysta z biblioteki Prisma do komunikacji z bazą danych.
 */
export async function getAllServicesWithBarbers() {
    try {
        const [services, activePromos] = await Promise.all([
            prisma.service.findMany({
                where: { isActive: true, isOnlineBookable: true },
                include: {
                    addons: { where: { isActive: true, isOnlineBookable: true }, select: { id: true } },
                    comboItems: { select: { id: true } },
                    barbers: {
                        select: {
                            id: true,
                            name: true,
                            imageUrl: true,
                        },
                    },
                    barberOverrides: {
                        select: {
                            barberId: true,
                            customPrice: true,
                            customDuration: true,
                            customBuffer: true,
                        },
                    },
                },
                orderBy: { duration: "desc" },
            }),
            getActiveServicePromotions(),
        ]);

        const formatted = services.map((s) => {
            const basePrice = Number(s.price);
            const promoCalc = calculateServicePrice(
                { id: s.id, category: s.category, price: basePrice },
                activePromos
            );

            return {
                ...s,
                price: basePrice,
                discountedPrice: promoCalc.discountedPrice,
                promoBadge: promoCalc.promoBadge,
                promoName: promoCalc.promoName,
                offPeakOffers: promoCalc.offPeakOffers ?? [],
                addonIds: s.addons.map((a) => a.id),
                comboItemIds: s.comboItems.map((c) => c.id),
                category: s.category,
                barberOverrides: s.barberOverrides.map((o) => ({
                    barberId: o.barberId,
                    customPrice: o.customPrice != null ? Number(o.customPrice) : null,
                    customDuration: o.customDuration,
                    customBuffer: o.customBuffer,
                })),
            };
        });

        return { success: true, data: formatted };
    } catch (err: unknown) {
        console.error("Błąd getAllServicesWithBarbers:", err);
        return { success: false, data: [] };
    }
}

/**
 * Funkcja getBarberDayDetails pobiera szczegółowe informacje o dostępności barbera w określonym dniu, w tym dostępne sloty czasowe, zajętość slotów oraz powody niedostępności.
 * Zwraca obiekt zawierający status sukcesu, informacje o dostępności, powody niedostępności oraz listy slotów czasowych.
 * W przypadku wystąpienia błędów podczas pobierania danych, funkcja loguje błąd i zwraca obiekt z informacją o błędzie.
 * Funkcja jest używana w kontekście serwera (server-side) i może być wywoływana w komponentach serwera lub w akcjach serwera.
 * W przypadku powodzenia, zwracane dane zawierają informacje o tym, czy barber jest dostępny w danym dniu, powody niedostępności, listę wszystkich slotów czasowych,
 *  listę zajętych slotów oraz informację o tym, czy wszystkie sloty na dany dzień już minęły.
 * @returns - Obiekt z statusem sukcesu i danymi szczegółów dnia barbera.
 * @param barberId - Identyfikator barbera, dla którego mają zostać pobrane szczegóły dnia.
 * @param dateStr - Data w formacie "YYYY-MM-DD", dla której mają zostać pobrane szczegóły dnia barbera.
 * @param requiredDuration - Wymagany czas trwania usługi w minutach, domyślnie ustawiony na 30 minut.
 */
export async function getBarberDayDetails(
    barberId: string,
    dateStr: string,
    requiredDuration: number = 30,
    serviceIds: string[] = []
): Promise<DayAvailability> {
    try {
        if (barberId === ANY_BARBER) {
            const candidates = await anyBarberCandidates(serviceIds, dateStr, "12:00");
            const lead = await getClientBookingLeadMinutes();
            const days = await Promise.all(candidates.map((c) => getBarberDayAvailability(c.barberId, dateStr, c.blockMinutes || requiredDuration, new Date(), lead)));
            return mergeAnyBarberDays(days);
        }
        return await getBarberDayAvailability(barberId, dateStr, requiredDuration, new Date(), await getClientBookingLeadMinutes());
    } catch (err: unknown) {
        console.error("Błąd getBarberDayDetails:", err);
        return {
            success: false,
            isWorking: false,
            reason: "Nie udało się wczytać terminów. Odśwież stronę.",
            slots: [],
            unavailableSlots: [],
            pastSlots: [],
            allPassedForToday: false,
            slotsUnavailableByDuration: [],
            slotsUnavailableByReservation: [],
        };
    }
}

const ANY_BARBER = "any";

interface AnyBarberCandidate {
    barberId: string;
    blockMinutes: number;
    totalDuration: number;
    totalPrice: number;
    quote: BookingQuote;
}

/**
 * Barberzy aktywni, wykonujący WSZYSTKIE wybrane usługi (pusta lista barberów usługi = cały zespół),
 * z długością i ceną liczoną tak samo jak przy zapisie (nadpisania cennika per barber).
 */
async function anyBarberCandidates(serviceIds: string[], dateStr: string, time: string, vipFreeVisit = false): Promise<AnyBarberCandidate[]> {
    if (serviceIds.length === 0) return [];
    const [barbers, services, promotions] = await Promise.all([
        prisma.barber.findMany({ where: { isActive: true }, select: { id: true } }),
        prisma.service.findMany({
            where: { id: { in: serviceIds }, isActive: true, isOnlineBookable: true },
            select: {
                id: true,
                name: true,
                duration: true,
                price: true,
                bufferTime: true,
                category: true,
                isAddon: true,
                isVipRefresh: true,
                barbers: { select: { id: true } },
                barberOverrides: true,
            },
        }),
        getActiveServicePromotions({ includeUpcoming: true }),
    ]);
    if (services.length !== new Set(serviceIds).size) return [];
    const startTime = parseWarsawTimeToUTC(dateStr, time);
    return barbers
        .filter((b) => services.every((s) => s.barbers.length === 0 || s.barbers.some((x) => x.id === b.id)))
        .map((b) => {
            const quote = quoteBooking({
                services: services.map((s) => ({ ...s, override: s.barberOverrides.find((o) => o.barberId === b.id) ?? null })),
                promotions,
                startTime,
                vipFreeVisit,
            });
            return { barberId: b.id, blockMinutes: quote.blockMinutes, totalDuration: quote.totalDuration, totalPrice: quote.totalPrice, quote };
        });
}

/**
 * Kolejność przydziału przy „Dowolny barber”: wolni o wybranej godzinie, bez reguły wykluczenia klienta,
 * od najmniej obłożonego w tym dniu (remis: mniej wizyt, potem kolejność id).
 */
async function rankAnyBarberCandidates(userId: string, serviceIds: string[], dateStr: string, time: string): Promise<string[]> {
    const candidates = await anyBarberCandidates(serviceIds, dateStr, time);
    const free: string[] = [];
    for (const c of candidates) {
        const day = await getBarberDayAvailability(c.barberId, dateStr, c.blockMinutes, new Date(), await getClientBookingLeadMinutes());
        if (!day.isWorking || !day.slots.includes(time) || day.unavailableSlots.includes(time)) continue;
        const restriction = await checkClientBarberRestriction(userId, c.barberId);
        if (!restriction.isRestricted) free.push(c.barberId);
    }
    const load = await countBarberDayLoad(free, dateStr);
    return free.sort((a, b) => (load.get(a) ?? 0) - (load.get(b) ?? 0) || a.localeCompare(b));
}

/**
 * Podgląd ceny z serwera przez tę samą `quoteBooking()` co przy zapisie: cennik barbera, promocja w terminie wizyty, darmowa wizyta VIP.
 * Dla „Dowolny barber” zwraca zakres cen kandydatów.
 */
export async function previewBookingQuoteAction(input: {
    serviceIds: string[];
    barberId: string;
    date: string;
    time: string;
    useVipFreeVisit?: boolean;
    discountCode?: string;
}): Promise<
    | ({
        success: true;
        totalPrice: number;
        minPrice: number;
        maxPrice: number;
        totalDiscount: number;
        totalDuration: number;
        promotionNames: string[];
        vipFreeVisit: boolean;
        vipCoveredServiceName: string | null;
    } & CodePreviewFields)
    | { success: false; message: string }
> {
    try {
        if (input.serviceIds.length === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.time)) {
            return { success: false, message: "Niepełne dane wyceny." };
        }
        let vip = false;
        const wantsCode = Boolean(input.discountCode && normalizeDiscountCode(input.discountCode));
        let authUserId: string | null = null;
        if (input.useVipFreeVisit || wantsCode) {
            const supabase = await createClient();
            const { data } = await supabase.auth.getUser();
            authUserId = data.user?.id ?? null;
        }
        if (input.useVipFreeVisit && authUserId) {
            const balance = await getSubscriptionBenefitBalance(authUserId);
            vip = balance.canUseFreeVisit;
        }
        let code: { code: string; discountType: "PERCENTAGE" | "FIXED_AMOUNT"; value: number } | null = null;
        let codeError: string | null = null;
        if (wantsCode) {
            if (!authUserId) codeError = "Zaloguj się, aby użyć kodu rabatowego.";
            else {
                const limit = await consumeRateLimit(rateLimitKey("discount-code", authUserId), 20, 10 * 60_000);
                if (!limit.allowed) codeError = `Zbyt wiele prób. Spróbuj ponownie za ${Math.ceil(limit.retryAfterSeconds / 60)} min.`;
                else {
                    const checked = await checkDiscountCode(input.discountCode ?? "", authUserId);
                    if (checked.ok) code = { code: checked.code.code, discountType: checked.code.rule.discountType, value: checked.code.rule.value };
                    else codeError = checked.error;
                }
            }
        }
        if (input.barberId === ANY_BARBER) {
            const candidates = await anyBarberCandidates(input.serviceIds, input.date, input.time, vip);
            if (candidates.length === 0) return { success: false, message: "Żaden barber nie wykonuje wszystkich wybranych usług." };
            const priced = candidates.map((c) => previewWithCode(c.quote, code, codeError)).sort((a, b) => a.quote.totalPrice - b.quote.totalPrice);
            const min = priced[0].quote.totalPrice;
            const max = priced[priced.length - 1].quote.totalPrice;
            return { success: true, totalPrice: min, minPrice: min, maxPrice: max, totalDiscount: 0, totalDuration: candidates[0].totalDuration, promotionNames: [], vipFreeVisit: vip, vipCoveredServiceName: null, ...priced[0].fields };
        }
        const services = await prisma.service.findMany({
            where: { id: { in: input.serviceIds }, isActive: true, isOnlineBookable: true },
            select: { id: true, name: true, duration: true, price: true, bufferTime: true, category: true, isAddon: true, isVipRefresh: true, barberOverrides: { where: { barberId: input.barberId }, take: 1 } },
        });
        if (services.length !== new Set(input.serviceIds).size) return { success: false, message: "Część usług nie jest już dostępna online." };
        const baseQuote = quoteBooking({
            services: services.map((s) => ({ ...s, override: s.barberOverrides[0] ?? null })),
            promotions: await getActiveServicePromotions({ includeUpcoming: true }),
            startTime: parseWarsawTimeToUTC(input.date, input.time),
            vipFreeVisit: vip,
        });
        const { quote, fields } = previewWithCode(baseQuote, code, codeError);
        return {
            success: true,
            ...fields,
            totalPrice: quote.totalPrice,
            minPrice: quote.totalPrice,
            maxPrice: quote.totalPrice,
            totalDiscount: quote.totalDiscount,
            totalDuration: quote.totalDuration,
            promotionNames: Array.from(new Set(quote.lines.map((l) => l.promotionName).filter((n): n is string => Boolean(n)))),
            vipFreeVisit: quote.vipFreeVisit,
            vipCoveredServiceName: quote.lines.find((l) => l.serviceId === quote.vipCoveredServiceId)?.name ?? null,
        };
    } catch (err) {
        console.error("Błąd previewBookingQuoteAction:", err);
        return { success: false, message: "Nie udało się wyliczyć ceny." };
    }
}

/**
 * Funkcja getMonthCalendarData pobiera dane kalendarza dla danego barbera w określonym miesiącu i roku, zwracając procent zajętości slotów czasowych dla każdego dnia miesiąca.
 * Zwraca obiekt, w którym klucze to daty w formacie "YYYY-MM-DD", a wartości to procent zajętości slotów (0-100) lub null, jeśli barber jest niedostępny w danym dniu.
 * W przypadku wystąpienia błędów podczas pobierania danych, funkcja loguje błąd i zwraca pusty obiekt.
 * Funkcja jest używana w kontekście serwera (server-side) i może być wywoływana w komponentach serwera lub w akcjach serwera.
 * W przypadku powodzenia, zwracane dane zawierają informacje o procentowej zajętości slotów dla każdego dnia miesiąca, uwzględniając harmonogram barbera, nadpisania dni pracy oraz rezerwacje.
 * @param barberId - Identyfikator barbera, dla którego mają zostać pobrane dane kalendarza.
 * @param year - Rok, dla którego mają zostać pobrane dane kalendarza.
 * @param month - Miesiąc, dla którego mają zostać pobrane dane kalendarza.
 * @returns - Obiekt z danymi kalendarza dla danego barbera w określonym miesiącu i roku.
 */
export async function getMonthCalendarData(
    barberId: string,
    year: number,
    month: number
): Promise<Record<string, number | null>> {
    return timed(`getMonthCalendarData ${barberId} ${year}-${month}`, async () => {
        const salonRules = await monthSalonRules.get();
        if (barberId === ANY_BARBER) {
            const barbers = await prisma.barber.findMany({ where: { isActive: true }, select: { id: true } });
            const maps = await Promise.all(barbers.map((b) => computeMonthCalendarForBarber(b.id, year, month, salonRules)));
            const merged: Record<string, number | null> = {};
            for (const key of new Set(maps.flatMap((m) => Object.keys(m)))) {
                const vals = maps.map((m) => m[key]).filter((v): v is number => typeof v === "number");
                merged[key] = vals.length > 0 ? Math.min(...vals) : null;
            }
            return merged;
        }
        return computeMonthCalendarForBarber(barberId, year, month, salonRules);
    });
}

/**
 * Dane kilku miesięcy kalendarza w jednym wywołaniu, liczone równolegle na serwerze.
 * Akcje serwerowe są kolejkowane po stronie klienta, więc osobne wywołania blokowałyby pobranie godzin dnia.
 */
export async function getCalendarMonthsData(barberId: string, year: number, month: number, count = 3): Promise<Record<string, number | null>> {
    const n = Math.min(Math.max(1, Math.floor(count)), 4);
    const months = Array.from({ length: n }, (_, i) => {
        const m0 = month - 1 + i;
        return { year: year + Math.floor(m0 / 12), month: (m0 % 12) + 1 };
    });
    const parts = await Promise.all(months.map((m) => getMonthCalendarData(barberId, m.year, m.month)));
    return Object.assign({}, ...parts);
}

/**
 * Widok miesiąca w kreatorze jest prezentacyjny (procent zajętości dnia) — reguły salonu mogą być do 60 s
 * nieaktualne. Walidacja terminu przy zapisie (createReservation) zawsze czyta bazę bez pamięci podręcznej.
 */
const monthSalonRules = ttlCache(60_000, () => getSalonRules());

async function computeMonthCalendarForBarber(
    barberId: string,
    year: number,
    month: number,
    salonRules: Awaited<ReturnType<typeof getSalonRules>>
): Promise<Record<string, number | null>> {
    try {
        const result: Record<string, number | null> = {};

        const now = new Date();
        const todayWarsawStr = getWarsawDateString(now);
        const currentWarsawMinute = getWarsawMinuteOfDay(now);

        const lastDay = new Date(year, month, 0).getDate();
        const monthStart = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
        const monthEnd = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

        const formattedMonth = String(month).padStart(2, '0');
        const startDateStr = `${year}-${formattedMonth}-01`;
        const endDateStr = `${year}-${formattedMonth}-${String(lastDay).padStart(2, '0')}`;

        const [schedules, dayOverrides, allDaysOff, allReservations] = await Promise.all([
            prisma.barberSchedule.findMany({ where: { barberId } }),
            prisma.barberDayOverride.findMany({
                where: {
                    barberId,
                    date: {
                        gte: startDateStr,
                        lte: endDateStr,
                    },
                },
            }),
            prisma.barberDayOff.findMany({
                where: {
                    barberId,
                    startDate: { lte: monthEnd },
                    endDate: { gte: monthStart },
                },
            }),
            prisma.reservation.findMany({
                where: {
                    barberId,
                    startTime: {
                        gte: monthStart,
                        lte: monthEnd,
                    },
                    status: { not: "CANCELLED" },
                },
                include: {
                    services: { select: { duration: true, bufferTime: true } },
                },
            }),
        ]);
        const scheduleMap = new Map(schedules.map((s) => [s.dayOfWeek, s]));
        const overrideMap = new Map(dayOverrides.map((o) => [o.date, o]));

        type ReservationWithServices = typeof allReservations[number];
        const reservationsByDay = new Map<number, ReservationWithServices[]>();
        for (const res of allReservations) {
            const dayStr = getWarsawDateString(new Date(res.startTime));
            const day = Number(dayStr.slice(8, 10));
            if (!reservationsByDay.has(day)) {
                reservationsByDay.set(day, []);
            }
            reservationsByDay.get(day)!.push(res);
        }

        for (let day = 1; day <= lastDay; day++) {
            const formattedDay = String(day).padStart(2, '0');
            const dateString = `${year}-${formattedMonth}-${formattedDay}`;

            const mmDd = dateString.slice(5);
            const isHoliday = salonRules.holidays.some(
                (h) => (h.date === dateString || h.date === mmDd) && h.isClosed
            );
            if (isHoliday) {
                result[dateString] = null;
                continue;
            }

            const date = new Date(year, month - 1, day);
            const rawDay = date.getDay();
            const dayOfWeek = rawDay === 0 ? 7 : rawDay;

            const override = overrideMap.get(dateString);

            if (override) {
                if (!override.isWorking) {
                    result[dateString] = null;
                    continue;
                }
                const workStart = override.startMinute;
                const workEnd = override.endMinute;
                const totalSlots = Math.ceil((workEnd - workStart) / 15);

                const dayReservations = reservationsByDay.get(day) || [];
                const busyRanges = dayReservations.map((res) => {
                    const resTime = new Date(res.startTime);
                    const startMin = getWarsawMinuteOfDay(resTime);
                    const dur = res.services?.reduce(
                        (sum, s) => sum + (s.duration || 30) + (s.bufferTime || 0),
                        0
                    ) || 30;
                    return { start: startMin, end: startMin + dur };
                });

                let bookedSlots = 0;
                for (let t = workStart; t < workEnd; t += 15) {
                    const isPast = (dateString < todayWarsawStr) || (dateString === todayWarsawStr && t <= currentWarsawMinute);
                    if (isPast || busyRanges.some((busy) => t < busy.end && t + 15 > busy.start)) {
                        bookedSlots++;
                    }
                }

                result[dateString] = totalSlots > 0 ? Math.round((bookedSlots / totalSlots) * 100) : 0;
                continue;
            }

            if (dayOfWeek === 7 || dayOfWeek === 6) {
                result[dateString] = null;
                continue;
            }

            const schedule = scheduleMap.get(dayOfWeek);
            if (schedule && !schedule.isWorking) {
                result[dateString] = null;
                continue;
            }

            const startOfDay = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
            const endOfDay = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));

            const dayOff = allDaysOff.find(
                (d) => d.startDate <= endOfDay && d.endDate >= startOfDay
            );

            if (dayOff) {
                result[dateString] = null;
                continue;
            }

            const workStart = schedule?.startMinute ?? 480;
            const workEnd = schedule?.endMinute ?? 960;
            const totalSlots = Math.ceil((workEnd - workStart) / 15);

            const dayReservations = reservationsByDay.get(day) || [];
            const busyRanges = dayReservations.map((res) => {
                const resTime = new Date(res.startTime);
                const startMin = getWarsawMinuteOfDay(resTime);
                const dur = res.services?.reduce(
                    (sum, s) => sum + (s.duration || 30) + (s.bufferTime || 0),
                    0
                ) || 30;
                return { start: startMin, end: startMin + dur };
            });

            let bookedSlots = 0;
            for (let t = workStart; t < workEnd; t += 15) {
                const isPast = (dateString < todayWarsawStr) || (dateString === todayWarsawStr && t <= currentWarsawMinute);
                if (isPast || busyRanges.some((busy) => t < busy.end && t + 15 > busy.start)) {
                    bookedSlots++;
                }
            }

            result[dateString] = totalSlots > 0 ? Math.round((bookedSlots / totalSlots) * 100) : 0;
        }

        return result;
    } catch (err: unknown) {
        console.error("Błąd getMonthCalendarData:", err);
        return {};
    }
}

type CreateReservationInput = {
    date: string;
    time: string;
    serviceIds: string[];
    barberId: string;
    paymentMethod: "ON_SITE" | "ONLINE";
    useVipFreeVisit?: boolean;
    discountCode?: string;
    waitlistEntryId?: string;
};

const SLOT_TAKEN_MESSAGE = "Wybrany termin został w międzyczasie zarezerwowany.";



/**
 * Funkcja createReservation tworzy rezerwację wizyty u barbera na podstawie podanych danych wejściowych.
 * Jeśli wybrano konkretnego barbera, funkcja wywołuje createReservationForBarber, aby utworzyć rezerwację dla tego barbera.
 * Jeśli wybrano opcję "Dowolny barber", funkcja rankuje dostępnych barberów i próbuje utworzyć rezerwację dla pierwszych pięciu kandydatów.
 * W przypadku braku dostępnych barberów lub zajętych slotów czasowych, funkcja zwraca odpowiedni komunikat o błędzie.
 * Funkcja obsługuje również uwierzytelnianie użytkownika oraz sprawdzanie limitów rezerwacji i stanu konta VIP.
 * @param data - Obiekt zawierający dane wejściowe do utworzenia rezerwacji, w tym datę, godzinę, identyfikatory usług, identyfikator barbera, metodę płatności oraz opcjonalne informacje o pakiecie VIP i kodzie rabatowym.
 * @returns - Obiekt zawierający status sukcesu oraz ewentualny komunikat o błędzie lub wymaganiu uwierzytelnienia.
 */
export async function createReservation(data: CreateReservationInput) {
    if (data.barberId !== ANY_BARBER) return createReservationForBarber(data);

    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { success: false, requiresAuth: true, message: "Zaloguj się, żeby zarezerwować wizytę." };

    const ranked = await rankAnyBarberCandidates(auth.user.id, Array.from(new Set(data.serviceIds)), data.date, data.time);
    if (ranked.length === 0) {
        return { success: false, message: "O tej godzinie nie ma już wolnego barbera. Wybierz inny termin." };
    }
    let last: Awaited<ReturnType<typeof createReservationForBarber>> | null = null;
    for (const barberId of ranked.slice(0, 5)) {
        last = await createReservationForBarber({ ...data, barberId });
        if (last.success || last.message !== SLOT_TAKEN_MESSAGE) return last;
    }
    return last ?? { success: false, message: SLOT_TAKEN_MESSAGE };
}

async function createReservationForBarber(data: CreateReservationInput) {
    try {
        const supabase = await createClient();
        const {
            data: { user: authUser },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !authUser) {
            return {
                success: false,
                requiresAuth: true,
                message: "Zaloguj się, żeby zarezerwować wizytę.",
            };
        }

        const dbUser = await prisma.user.findUnique({
            where: { id: authUser.id },
            select: { id: true, email: true, phonePrefix: true, phoneBody: true, isBlocked: true, noShowCount: true, noShowBypass: true, lastNoShowAt: true },
        });

        if (!dbUser) {
            return {
                success: false,
                requiresAuth: true,
                message: "Nie udało się wczytać Twojego konta. Wyloguj się i zaloguj ponownie.",
            };
        }

        const limited = await checkRateLimits(
            [
                { scope: "reservation-user", value: dbUser.id, limit: 15, windowMs: 10 * 60_000 },
                { scope: "reservation-ip", value: await clientIp(), limit: 30, windowMs: 10 * 60_000 },
            ],
            "Za dużo rezerwacji w krótkim czasie"
        );
        if (limited) return { success: false, requiresAuth: false, message: limited };

        if (!validatePhone(dbUser.phonePrefix, dbUser.phoneBody).ok) {
            return {
                success: false,
                error: "PHONE_REQUIRED",
                message: "Uzupełnij numer telefonu w Ustawieniach konta, aby zarezerwować wizytę.",
            };
        }

        const salonSettings = await prisma.salonSettings.findUnique({
            where: { id: "default" },
        });

        const noShowEvaluation = evaluateNoShowState({
            noShowCount: dbUser.noShowCount,
            lastNoShowAt: dbUser.lastNoShowAt,
            noShowBypass: dbUser.noShowBypass,
            isBlocked: dbUser.isBlocked,
            expirationDays: salonSettings?.noShowExpirationDays,
            enforceOnlineOnStrikes: salonSettings?.enforceOnlineOnStrikes,
        });

        if (noShowEvaluation.isBlocked) {
            return {
                success: false,
                message: "Rezerwacja online jest zablokowana z powodu nieobecności bez odwołania. Zadzwoń do salonu, a odblokujemy konto.",
            };
        }

        const restriction = await checkClientBarberRestriction(dbUser.id, data.barberId);
        if (restriction.isRestricted) {
            return {
                success: false,
                message: restriction.reason || "Ten barber nie przyjmie tej wizyty. Wybierz innego barbera.",
            };
        }

        let isVipFreeVisit = false;
        let vipPlanName = "";
        let activeSubscriptionId: string | null = null;
        let vipBalance: SubscriptionBenefitBalance | null = null;
        let vipBenefitType: VipBenefitType = "FULL_SERVICE";

        if (data.useVipFreeVisit) {
            const balance = await getSubscriptionBenefitBalance(dbUser.id);
            vipBalance = balance;

            if (!balance.hasActiveSubscription) {
                return {
                    success: false,
                    message: "Nie masz aktywnego pakietu VIP.",
                };
            }

            if (!balance.canUseFreeVisit) {
                return {
                    success: false,
                    message: `Wizyty z pakietu na ten miesiąc są już wykorzystane (${balance.fullServicesUsed}/${balance.fullServicesTotal}).`,
                };
            }

            isVipFreeVisit = true;
            vipPlanName = balance.planName || "Pakiet VIP";
            activeSubscriptionId = balance.subscriptionId || null;
        }

        if (data.serviceIds && data.serviceIds.length > 0) {
            const horizonDays = salonSettings?.bookingHorizonDays ?? 30;
            const maxAllowedDate = new Date();
            maxAllowedDate.setDate(maxAllowedDate.getDate() + horizonDays);
            const reqDateTime = parseWarsawTimeToUTC(data.date, data.time);
            if (reqDateTime > maxAllowedDate) {
                return {
                    success: false,
                    message: `Online rezerwujemy maksymalnie ${horizonDays} dni do przodu. Wybierz wcześniejszy termin.`,
                };
            }
        }

        if (data.paymentMethod === "ON_SITE") {
            if (salonSettings && !salonSettings.allowOnSitePayment) {
                return {
                    success: false,
                    message: "Płatność w salonie jest teraz wyłączona. Wybierz płatność online.",
                };
            }
            if (noShowEvaluation.enforceOnlinePayment) {
                return {
                    success: false,
                    message: "Ze względu na wcześniejszą nieobecność bez odwołania prosimy o płatność online.",
                };
            }
        } else if (data.paymentMethod === "ONLINE") {
            if (salonSettings && !salonSettings.allowOnlinePayment) {
                return {
                    success: false,
                    message: "Płatność online jest teraz niedostępna. Wybierz płatność w salonie.",
                };
            }
        }

        if (!data.serviceIds || data.serviceIds.length === 0) {
            return { success: false, message: "Nie wybrano żadnej usługi." };
        }

        const selectedServices = await prisma.service.findMany({
            where: { id: { in: data.serviceIds }, isActive: true, isOnlineBookable: true },
            select: {
                id: true,
                name: true,
                duration: true,
                price: true,
                bufferTime: true,
                category: true,
                isAddon: true,
                isVipRefresh: true,
                addonFor: { select: { id: true } },
                barbers: { select: { id: true } },
                barberOverrides: data.barberId
                    ? {
                        where: { barberId: data.barberId },
                        take: 1,
                    }
                    : false,
            },
        });

        if (selectedServices.length !== new Set(data.serviceIds).size) {
            return {
                success: false,
                message: "Część wybranych usług nie jest dostępna w rezerwacji online. Zadzwoń do salonu lub odśwież listę usług.",
            };
        }
        if (!selectedServices.every((s) => s.barbers.length === 0 || s.barbers.some((b) => b.id === data.barberId))) {
            return { success: false, message: "Wybrany barber nie wykonuje wszystkich wybranych usług. Zmień barbera albo usługi." };
        }
        const addonError = validateAddonSelection(selectedServices);
        if (addonError) {
            return { success: false, message: addonError };
        }

        if (isVipFreeVisit && vipBalance) {
            const coverage = pickVipCoverage(
                selectedServices.map((sv) => ({ id: sv.id, name: sv.name, price: Number(sv.price), isAddon: sv.isAddon, isVipRefresh: sv.isVipRefresh })),
                vipBalance
            );
            if (!coverage.ok) return { success: false, message: coverage.error };
            vipBenefitType = coverage.type;
        }

        const baseQuote = quoteBooking({
            services: selectedServices.map((s) => ({ ...s, override: s.barberOverrides?.[0] ?? null })),
            promotions: await getActiveServicePromotions({ includeUpcoming: true }),
            startTime: parseWarsawTimeToUTC(data.date, data.time),
            vipFreeVisit: isVipFreeVisit,
        });
        let discount: { id: string; code: string; amount: number } | null = null;
        let quote = baseQuote;
        if (data.discountCode && normalizeDiscountCode(data.discountCode)) {
            const checked = await checkDiscountCode(data.discountCode, dbUser.id);
            if (!checked.ok) return { success: false, message: checked.error, error: "DISCOUNT_CODE" };
            const applied = applyDiscountCodeToQuote(baseQuote, checked.code.rule);
            if (applied.codeDiscount <= 0) {
                return { success: false, message: applied.promotionsBetter ? PROMOTIONS_BETTER : "Kod nie obniża ceny tej wizyty.", error: "DISCOUNT_CODE" };
            }
            quote = applied;
            discount = { id: checked.code.id, code: checked.code.code, amount: applied.codeDiscount };
        }
        const totalDuration = quote.totalDuration;
        const maxBuffer = quote.bufferMinutes;
        const totalPrice = quote.totalPrice;
        const vipCoversAll = (isVipFreeVisit || discount !== null) && totalPrice <= 0;
        const vipCoveredName = quote.lines.find((l) => l.serviceId === quote.vipCoveredServiceId)?.name ?? null;

        const reservationDateTime = parseWarsawTimeToUTC(data.date, data.time);
        const reservationEndTime = new Date(reservationDateTime.getTime() + (totalDuration + maxBuffer) * 60 * 1000);

        if (reservationDateTime.getTime() <= Date.now()) {
            return {
                success: false,
                message: "Nie można zarezerwować terminu, który już minął. Wybierz termin w przyszłości.",
            };
        }
        const leadMinutes = await getClientBookingLeadMinutes();
        if (reservationDateTime.getTime() < Date.now() + leadMinutes * 60_000) {
            return {
                success: false,
                message: `Online rezerwujemy z wyprzedzeniem co najmniej ${formatLead(leadMinutes)}. Wybierz późniejszą godzinę albo zadzwoń do salonu.`,
            };
        }

        const startOfDay = parseWarsawTimeToUTC(data.date, "00:00");
        const endOfDay = new Date(parseWarsawTimeToUTC(data.date, "23:59").getTime() + 59 * 1000 + 999);

        const isOnline = vipCoversAll ? false : data.paymentMethod === "ONLINE";

        const settings = await prisma.salonSettings.findUnique({ where: { id: "default" } });
        const userStrikes = dbUser.noShowCount;

        if (!vipCoversAll && data.paymentMethod === "ON_SITE") {
            if (settings && !settings.allowOnSitePayment) {
                return {
                    success: false,
                    message: "Płatność w salonie jest teraz wyłączona. Wybierz płatność online.",
                };
            }
            if (settings && settings.enforceOnlineOnStrikes && userStrikes >= (settings.maxNoShowStrikes ?? 3)) {
                return {
                    success: false,
                    message: "Ze względu na wcześniejszą nieobecność bez odwołania prosimy o płatność online.",
                };
            }
        }

        {
            const js = new Date(`${data.date}T12:00:00Z`).getUTCDay();
            const [schedule, blocked] = await Promise.all([
                getBarberDailySchedule(data.barberId, data.date),
                getBlockedRangesForTarget({ dateStr: data.date, dayOfWeek: js === 0 ? 7 : js, barberId: data.barberId }),
            ]);
            const startMinute = getWarsawMinuteOfDay(reservationDateTime);
            const conflict = findBookingConflict({
                startMinute,
                endMinute: startMinute + totalDuration,
                schedule,
                blocked,
            });
            if (conflict) {
                return { success: false, message: conflict };
            }
        }

        const reservation = await prisma.$transaction(async (tx) => {
            await expirePendingReservations(tx);

            await acquireBarberDayLock(tx, data.barberId, data.date);

            if (isVipFreeVisit && activeSubscriptionId) {
                await lockSubscriptionBalance(tx, activeSubscriptionId);
                const fresh = await getSubscriptionBenefitBalance(dbUser.id, tx);
                const recheck = pickVipCoverage(
                    selectedServices.map((sv) => ({ id: sv.id, name: sv.name, price: Number(sv.price), isAddon: sv.isAddon, isVipRefresh: sv.isVipRefresh })),
                    fresh
                );
                if (!recheck.ok) throw new Error(recheck.error);
                vipBenefitType = recheck.type;
            }

            if (discount) {
                await lockDiscountCode(tx, discount.id);
                const fresh = await checkDiscountCode(discount.code, dbUser.id, tx);
                if (!fresh.ok) throw new Error(fresh.error);
            }

            const existingReservations = await tx.reservation.findMany({
                where: {
                    barberId: data.barberId,
                    ...getActiveReservationBlockCondition(),
                    startTime: {
                        gte: startOfDay,
                        lte: endOfDay,
                    },
                },
                include: {
                    services: { select: { duration: true, bufferTime: true } },
                },
            });

            const reqStart = reservationDateTime.getTime();
            const reqEnd = reservationEndTime.getTime();

            for (const res of existingReservations) {
                const rawDuration = res.services.reduce((acc, s) => acc + (s.duration || 30), 0);
                const maxBuf = res.services.reduce((acc, s) => Math.max(acc, s.bufferTime || 0), 0);

                const resDuration = (rawDuration > 0 ? rawDuration : 30) + maxBuf;
                const resStart = new Date(res.startTime).getTime();
                const resEnd = resStart + resDuration * 60 * 1000;

                if (reqStart < resEnd && reqEnd > resStart) {
                    throw new Error(SLOT_TAKEN_MESSAGE);
                }
            }

            const paymentExpiresAt = isOnline ? new Date(Date.now() + PENDING_PAYMENT_HOLD_MS) : null;
            const initialStatus = vipCoversAll
                ? "CONFIRMED"
                : isOnline
                    ? "PENDING_PAYMENT"
                    : "CONFIRMED";
            const initialPaymentStatus = vipCoversAll ? "PAID" : "PENDING";

            return await tx.reservation.create({
                data: {
                    startTime: reservationDateTime,
                    endTime: reservationEndTime,
                    totalPrice: totalPrice,
                    userId: dbUser.id,
                    barberId: data.barberId,
                    paymentMethod: vipCoversAll ? "ONLINE" : data.paymentMethod,
                    paymentStatus: initialPaymentStatus,
                    status: initialStatus,
                    paymentExpiresAt,
                    internalNotes:
                        [
                            isVipFreeVisit
                                ? totalPrice <= 0 && !discount
                                    ? `PAKIET VIP: Darmowa wizyta w ramach subskrypcji (${vipPlanName})`
                                    : `PAKIET VIP (${vipPlanName}): pokrywa „${vipCoveredName ?? "usługa główna"}”, dodatki płatne`
                                : null,
                            discount ? `Kod rabatowy ${discount.code}: −${discount.amount.toFixed(2)} zł` : null,
                        ]
                            .filter(Boolean)
                            .join(" · ") || null,
                    services: {
                        create: quoteLinesToReservationServices(quote.lines),
                    },
                    ...(isVipFreeVisit && activeSubscriptionId
                        ? { subscriptionUsage: { create: { subscriptionId: activeSubscriptionId, benefitType: vipBenefitType } } }
                        : {}),
                    ...(discount ? { discountRedemption: { create: { codeId: discount.id, userId: dbUser.id, amount: discount.amount } } } : {}),
                },
                select: { id: true },
            });
        });

        revalidatePath("/reservations");

        await settleWaitlistAfterBooking({
            barberId: data.barberId,
            start: reservationDateTime,
            end: reservationEndTime,
            userId: dbUser.id,
            waitlistEntryId: data.waitlistEntryId ?? null,
        }).catch((err) => console.error("[waitlist] Rozliczenie kolejki po rezerwacji:", err));

        if (isVipFreeVisit && activeSubscriptionId) {
            await recordAuditLog({
                userId: dbUser.id,
                action: "VIP_BENEFIT_USED",
                entity: "Reservation",
                entityId: reservation.id,
                newValues: { subscriptionId: activeSubscriptionId, benefitType: vipBenefitType, source: "ONLINE" },
            }).catch(() => undefined);
        }

        if (discount) {
            await recordAuditLog({
                userId: dbUser.id,
                action: "DISCOUNT_CODE_USED",
                entity: "Reservation",
                entityId: reservation.id,
                newValues: { codeId: discount.id, code: discount.code, amount: discount.amount, source: "ONLINE" },
            }).catch(() => undefined);
        }

        if (vipCoversAll) {
            await notifyEvent("BOOKED", { reservationId: reservation.id, actorUserId: dbUser.id });
            return {
                success: true,
                message: isVipFreeVisit
                    ? "Wizyta została zarezerwowana bezpłatnie w ramach Twojego pakietu VIP!"
                    : "Wizyta została zarezerwowana — kod rabatowy pokrył całą kwotę.",
                reservationId: reservation.id,
                isVipFreeVisit,
                checkoutUrl: null,
            };
        }

        let checkoutUrl: string | null = null;
        let checkoutError: string | null = isOnline && !process.env.STRIPE_SECRET_KEY ? "Płatności online są chwilowo niedostępne." : null;
        if (isOnline && process.env.STRIPE_SECRET_KEY) {
            try {
                const { stripe } = await import("@/lib/stripe");
                const origin = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
                const customerRow = await prisma.user.findUnique({ where: { id: dbUser.id }, select: { stripeCustomerId: true } });

                const lineItems = quote.lines.filter((s) => s.finalPrice > 0).map((s) => ({
                    price_data: {
                        currency: "pln",
                        product_data: {
                            name: `Fresh Cut: ${s.name}`,
                            description: `Rezerwacja terminu: ${data.date} o ${data.time}`,
                        },
                        unit_amount: Math.round(s.finalPrice * 100),
                    },
                    quantity: 1,
                }));

                const session = await stripe.checkout.sessions.create({
                    line_items: lineItems,
                    mode: "payment",
                    locale: "pl",
                    expires_at: Math.floor((Date.now() + CHECKOUT_SESSION_TTL_MS) / 1000),
                    ...(customerRow?.stripeCustomerId
                        ? { customer: customerRow.stripeCustomerId }
                        : { customer_email: dbUser.email ?? authUser.email ?? undefined, customer_creation: "always" as const }),
                    success_url: `${origin}/reservations/success?id=${reservation.id}&session_id={CHECKOUT_SESSION_ID}`,
                    cancel_url: `${origin}/reservations?cancelled=true`,
                    metadata: {
                        reservationId: reservation.id,
                        userId: dbUser.id,
                    },
                });

                checkoutUrl = session.url;
                if (!checkoutUrl) checkoutError = "Nie udało się otworzyć płatności online.";
            } catch (stripeErr) {
                console.error("Błąd tworzenia sesji Stripe:", stripeErr);
                checkoutError = "Nie udało się połączyć z systemem płatności.";
            }
        }

        if (isOnline && checkoutError) {
            await prisma.reservation.updateMany({
                where: { id: reservation.id, status: "PENDING_PAYMENT" },
                data: { status: "CANCELLED", cancellationReason: `Nie utworzono płatności online: ${checkoutError}` },
            });
            revalidatePath("/reservations");
            return {
                success: false,
                message: `${checkoutError} Termin nie został zarezerwowany — spróbuj ponownie albo wybierz płatność w salonie.`,
                error: "CHECKOUT_UNAVAILABLE",
            };
        }

        if (!isOnline) await notifyEvent("BOOKED", { reservationId: reservation.id, actorUserId: dbUser.id });

        return {
            success: true,
            message: isOnline ? "Przekierowanie do płatności..." : "Rezerwacja potwierdzona!",
            reservationId: reservation.id,
            checkoutUrl,
        };
    } catch (err: unknown) {
        console.error("BŁĄD BAZY createReservation:", err);
        return {
            success: false,
            message: userFacingBookingError(err, "Wystąpił błąd podczas zapisu rezerwacji."),
        };
    }
}

/**
 * Dodaje klienta do kolejki rezerwowej na zwolniony termin w wybranym dniu.
 */
export async function addToWaitlistAction(data: {
    barberId: string;
    targetDate: string;
    preferredTimeRange?: "ALL_DAY" | "MORNING" | "AFTERNOON";
    serviceIds: string[];
    currentReservationId?: string;
}) {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
        return { success: false, message: "Zaloguj się, żeby zapisać się do kolejki." };
    }

    const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        select: { id: true, email: true, fullName: true, phonePrefix: true, phoneBody: true },
    });

    if (!dbUser) {
        return { success: false, message: "Nie udało się wczytać Twojego konta. Wyloguj się i zaloguj ponownie." };
    }

    const limited = await checkRateLimits([{ scope: "waitlist-add", value: dbUser.id, limit: 10, windowMs: 60 * 60_000 }], "Za dużo zapisów do kolejki");
    if (limited) return { success: false, message: limited };

    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.targetDate) || data.targetDate < toWarsawDayKey(new Date())) {
        return { success: false, message: "Wybierz dzisiejszy albo przyszły dzień." };
    }
    if (data.serviceIds.length === 0) return { success: false, message: "Wybierz usługi, na które czekasz." };
    if (await findActiveWaitlistEntry(dbUser.id, data.barberId || "any", data.targetDate)) {
        return { success: false, message: "Już czekasz w kolejce na ten dzień u tego barbera. Powiadomimy Cię, gdy zwolni się termin." };
    }

    let barberName = "Dowolny Barber";
    if (data.barberId && data.barberId !== "any") {
        const b = await prisma.barber.findUnique({
            where: { id: data.barberId },
            select: { name: true },
        });
        if (b) barberName = b.name;
    }

    const services = await prisma.service.findMany({
        where: { id: { in: data.serviceIds } },
        select: { name: true },
    });

    const entry = await addToWaitlist({
        userId: dbUser.id,
        userEmail: dbUser.email ?? user.email ?? "",
        userName: dbUser.fullName,
        userPhone: `${dbUser.phonePrefix} ${dbUser.phoneBody}`,
        barberId: data.barberId,
        barberName,
        targetDate: data.targetDate,
        preferredTimeRange: data.preferredTimeRange || "ALL_DAY",
        serviceIds: data.serviceIds,
        serviceNames: services.map((s) => s.name),
        currentReservationId: data.currentReservationId,
    });

    revalidatePath("/profile");
    return { success: true, entry };
}

/**
 * „Nie pasuje mi” — oferta tego terminu znika, klient zostaje w kolejce na inne terminy tego dnia.
 * (Rezerwacja z oferty to zwykły zapis wizyty z linku — „kto pierwszy, ten lepszy”.)
 */
export async function skipWaitlistOfferAction(waitlistId: string) {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { error: "Musisz być zalogowany." };
    if (!(await skipWaitlistOffer(waitlistId, user.id))) return { error: "Ta oferta jest już nieaktualna." };
    revalidatePath("/profile");
    return { success: true };
}

/** Rezygnacja z kolejki na dany dzień. */
export async function leaveWaitlistAction(waitlistId: string) {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { error: "Musisz być zalogowany." };
    if (!(await cancelWaitlistEntry(waitlistId, user.id))) return { error: "Nie znaleziono wpisu w kolejce." };
    revalidatePath("/profile");
    return { success: true };
}
