"use server";

import { supersedeChangeOffers } from "@/lib/reservations/change-offer-server";
import { getActiveServicePromotions } from "@/lib/promotions";
import { applyDiscountCodeToQuote as applyCode, quoteBooking, quoteLinesToReservationServices, validateAddonSelection } from "@/lib/pricing/booking-quote";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { revalidatePath } from "next/cache";
import { startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, format } from "date-fns";
import type { Prisma, ReservationStatus } from "@prisma/client";
import { parseWarsawTimeToUTC } from "@/lib/calendar";
import { ensureAppointmentTransaction } from "@/lib/finance/transactions";
import { toWarsawDayKey, withBarberDayLock } from "@/lib/db/locks";
import { shiftBarberDayForDelay } from "@/lib/calendar/running-late";
import { computeCalendarAxis, type CalendarTimeline } from "@/lib/calendar/timeline";
import { clampToOpening, getSalonOpeningHours, isoDayOfWeekFromKey, openingForDay, type OpeningHour } from "@/lib/settings/opening-hours";
import { getBlockedRangesForTarget } from "@/lib/calendar/blocked-slots";
import { getBarberDailySchedule } from "@/lib/staff/schedules";
import { checkDiscountCode, lockDiscountCode } from "@/lib/discount-codes/server";
import { codeMessageForStaff, normalizeDiscountCode } from "@/lib/discount-codes/core";
import { PROMOTIONS_BETTER } from "@/lib/discount-codes/preview";
import { extendedShiftEnd } from "@/lib/admin/fast-walkin";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { notifyEvent } from "@/lib/notifications/events";
import { refundOnlineCancellation, type CancellationRefund } from "@/lib/finance/refund-core";
import { getMinutesFromDate, minutesToTimeString } from "@/lib/time-utils";
import { CLIENT_SEARCH_MIN, clientSearchWhere, parseClientSearch } from "@/lib/calendar/client-search";
import { checkClientBarberRestriction } from "@/lib/reservations/restrictions";
import { recordNoShowIncident, revertNoShowIncident } from "@/lib/reservations/no-show";
import { revertSubscriptionUsage } from "@/lib/membership/subscription-benefits";
import {
    rescheduleAppointmentAction,
    getBarberDayAvailabilityAction,
    type RescheduleAppointmentInput,
    type RescheduleAvailabilityResult,
    type SlotAvailabilityItem,
} from "./reschedule-actions";

export {
    rescheduleAppointmentAction,
    getBarberDayAvailabilityAction,
    type RescheduleAppointmentInput,
    type RescheduleAvailabilityResult,
    type SlotAvailabilityItem,
};

export interface CalendarAppointmentItem {
    id: string;
    startTime: string;
    endTime: string;
    status: ReservationStatus;
    totalPrice: number;
    paymentMethod: string;
    paymentStatus: string;
    internalNotes?: string | null;
    cancellationReason?: string | null;
    user: {
        id: string;
        fullName: string;
        email: string | null;
        phone: string;
        avatarUrl?: string | null;
        noShowCount: number;
        isBlocked: boolean;
        isVip: boolean;
        isGuest?: boolean;
    };
    barber: {
        id: string;
        name: string;
        role: string;
        imageUrl?: string | null;
        breakStartMinute?: number | null;
        breakEndMinute?: number | null;
    };
    services: {
        name: string;
        duration: number;
        price: number;
        imageUrl?: string | null;
    }[];
}

export interface CalendarBlockItem {
    id: string;
    scope: string;
    startDate?: string | null;
    endDate?: string | null;
    startMinute?: number | null;
    endMinute?: number | null;
    reason?: string | null;
    barberIds: string[];
    title: string;
    isAllDay: boolean;
    daysOfWeek: number[];
    dayOfWeek?: number | null;
}

export interface CalendarSalonData {
    selectedDate: string;
    view: "day" | "week" | "month";
    fetchedAt: string;
    barbers: {
        id: string;
        name: string;
        role: string;
        imageUrl?: string | null;
        breakStartMinute?: number | null;
        breakEndMinute?: number | null;
        breaks?: { startMinute: number; endMinute: number; name?: string }[];
    }[];
    appointments: CalendarAppointmentItem[];
    blocks: CalendarBlockItem[];
    timeline: CalendarTimeline;
    openingHours: OpeningHour[];
}

const PHONE_MIN_DIGITS = 9;

/**
 * Normalizuje numer telefonu do części krajowej (bez +48 / 0048). Zwraca null, gdy numer jest zbyt krótki,
 * aby bezpiecznie deduplikować klientów.
 */
function normalizePlPhoneBody(raw?: string | null): string | null {
    let digits = (raw || "").replace(/\D/g, "");
    if (digits.startsWith("0048")) digits = digits.slice(4);
    else if (digits.startsWith("48") && digits.length === 11) digits = digits.slice(2);
    return digits.length >= PHONE_MIN_DIGITS ? digits : null;
}

/**
 * Szuka istniejącego (niezarchiwizowanego) klienta po numerze telefonu.
 * Preferuje konto zarejestrowane (isGuest: false), a wśród równorzędnych — najstarsze.
 */
async function findActiveCustomerByPhone(tx: Prisma.TransactionClient, phoneBody: string) {
    return tx.user.findFirst({
        where: { phoneBody, isArchived: false, deletedAt: null },
        orderBy: [{ isGuest: "asc" }, { createdAt: "asc" }],
    });
}

/**
 * Pobiera wizyty i dane pracowników dla kalendarza salonu Fresh Cut.
 */
export async function getCalendarSalonData(
    dateStr: string,
    view: "day" | "week" | "month" = "day",
    barberId?: string
): Promise<CalendarSalonData> {
    await assertPermission("VIEW_SALON_CALENDAR");

    const targetDate = new Date(dateStr);
    let rangeStart: Date;
    let rangeEnd: Date;

    if (view === "week") {
        rangeStart = startOfWeek(targetDate, { weekStartsOn: 1 });
        rangeEnd = endOfWeek(targetDate, { weekStartsOn: 1 });
    } else if (view === "month") {
        const monthStart = startOfMonth(targetDate);
        const monthEnd = endOfMonth(targetDate);
        rangeStart = startOfWeek(monthStart, { weekStartsOn: 1 });
        rangeEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
    } else {
        rangeStart = startOfDay(targetDate);
        rangeEnd = endOfDay(targetDate);
    }

    const rangeDayKeys: string[] = [];
    for (let d = new Date(rangeStart); d <= rangeEnd; d = new Date(d.getTime() + 86_400_000)) {
        rangeDayKeys.push(format(d, "yyyy-MM-dd"));
    }

    const [barbers, reservations, blocks, dayOverrides, openingHours] = await Promise.all([
        prisma.barber.findMany({
            where: { isActive: true },
            select: {
                id: true,
                name: true,
                role: true,
                imageUrl: true,
                breakStartMinute: true,
                breakEndMinute: true,
                schedules: {
                    select: {
                        dayOfWeek: true,
                        startMinute: true,
                        endMinute: true,
                        isWorking: true,
                        breaks: {
                            select: { startMinute: true, endMinute: true, name: true },
                        },
                    },
                },
            },
            orderBy: { name: "asc" },
        }),
        prisma.reservation.findMany({
            where: {
                startTime: {
                    gte: rangeStart,
                    lte: rangeEnd,
                },
                ...(barberId && barberId !== "all" ? { barberId } : {}),
            },
            include: {
                user: {
                    select: {
                        id: true,
                        fullName: true,
                        email: true,
                        phonePrefix: true,
                        phoneBody: true,
                        avatarUrl: true,
                        noShowCount: true,
                        isBlocked: true,
                        isGuest: true,
                        subscriptions: {
                            where: {
                                status: "ACTIVE",
                                expiresAt: { gt: new Date() },
                            },
                            select: { id: true, status: true },
                            take: 1,
                        },
                    },
                },
                barber: {
                    select: {
                        id: true,
                        name: true,
                        role: true,
                        imageUrl: true,
                        breakStartMinute: true,
                        breakEndMinute: true,
                    },
                },
                services: {
                    include: {
                        service: { select: { name: true, imageUrl: true } },
                    },
                },
            },
            orderBy: { startTime: "asc" },
        }),
        prisma.timeSlotBlock.findMany({
            where: {
                isActive: true,
                OR: [
                    { isRecurring: true },
                    {
                        startDate: { lte: format(rangeEnd, "yyyy-MM-dd") },
                        endDate: { gte: format(rangeStart, "yyyy-MM-dd") },
                    },
                    {
                        startDate: null,
                        endDate: null,
                    },
                ],
            },
            select: {
                id: true,
                scope: true,
                startDate: true,
                endDate: true,
                startMinute: true,
                endMinute: true,
                reason: true,
                barberIds: true,
                title: true,
                isAllDay: true,
                daysOfWeek: true,
                dayOfWeek: true,
            },
        }),
        prisma.barberDayOverride.findMany({
            where: { date: { in: rangeDayKeys }, isWorking: true },
            select: { date: true, startMinute: true, endMinute: true },
        }),
        getSalonOpeningHours(),
    ]);

    const appointments: CalendarAppointmentItem[] = reservations.map((r) => {
        const phone = `${r.user.phonePrefix || "+48"} ${r.user.phoneBody || ""}`.trim();
        const isVip = Boolean(r.user.subscriptions && r.user.subscriptions.length > 0);
        const isGuest = r.user.isGuest;

        return {
            id: r.id,
            startTime: r.startTime.toISOString(),
            endTime: r.endTime.toISOString(),
            status: r.status,
            totalPrice: Number(r.totalPrice),
            paymentMethod: r.paymentMethod,
            paymentStatus: r.paymentStatus,
            internalNotes: r.internalNotes,
            cancellationReason: r.cancellationReason,
            user: {
                id: r.user.id,
                fullName: r.user.fullName || "Klient Salonu",
                email: r.user.email,
                phone,
                avatarUrl: r.user.avatarUrl,
                noShowCount: r.user.noShowCount,
                isBlocked: r.user.isBlocked,
                isVip,
                isGuest,
            },
            barber: {
                ...r.barber,
                role: r.barber.role || "Barber",
            },
            services: r.services.map((s) => ({
                name: s.service.name,
                duration: s.duration,
                price: Number(s.priceAtBooking),
                imageUrl: s.service.imageUrl,
            })),
        };
    });

    const rangeDaysOfWeek = new Set(
        rangeDayKeys.map((key) => {
            const [yy, mm, dd] = key.split("-").map(Number);
            const js = new Date(Date.UTC(yy, mm - 1, dd, 12)).getUTCDay();
            return js === 0 ? 7 : js;
        })
    );

    const formattedBlocks: CalendarBlockItem[] = blocks.map((b) => ({
        id: b.id,
        scope: b.scope === "SALON" ? "ALL_SALON" : b.scope,
        startDate: b.startDate,
        endDate: b.endDate,
        startMinute: b.startMinute,
        endMinute: b.endMinute,
        reason: b.reason,
        barberIds: b.barberIds,
        title: b.title,
        isAllDay: b.isAllDay,
        daysOfWeek: b.daysOfWeek,
        dayOfWeek: b.dayOfWeek,
    }));

    return {
        selectedDate: dateStr,
        view,
        fetchedAt: new Date().toISOString(),
        barbers: barbers.map((b) => {
            const jsDay = targetDate.getDay();
            const dayOfWeekIso = jsDay === 0 ? 7 : jsDay;
            const schedule = b.schedules?.find((s) => s.dayOfWeek === dayOfWeekIso);
            const customBreaks =
                schedule?.breaks && schedule.breaks.length > 0
                    ? schedule.breaks
                    : b.breakStartMinute != null && b.breakEndMinute != null
                        ? [{ startMinute: b.breakStartMinute, endMinute: b.breakEndMinute, name: "Przerwa obiadowa" }]
                        : [];

            return {
                id: b.id,
                name: b.name,
                role: b.role || "Barber",
                imageUrl: b.imageUrl,
                breakStartMinute: b.breakStartMinute,
                breakEndMinute: b.breakEndMinute,
                breaks: customBreaks,
            };
        }),
        appointments,
        blocks: formattedBlocks,
        openingHours,
        timeline: computeCalendarAxis([
                ...barbers.flatMap((b) =>
                    (b.schedules ?? [])
                        .filter((sch) => sch.isWorking && rangeDaysOfWeek.has(sch.dayOfWeek))
                        .map((sch) => clampToOpening({ startMinute: sch.startMinute, endMinute: sch.endMinute }, openingForDay(openingHours, sch.dayOfWeek)))
                        .filter((w): w is { startMinute: number; endMinute: number } => w !== null)
                ),
                ...dayOverrides
                    .map((o) => {
                        const opening = openingForDay(openingHours, isoDayOfWeekFromKey(o.date));
                        const shift = { startMinute: o.startMinute, endMinute: o.endMinute };
                        return opening.isOpen ? clampToOpening(shift, opening) : shift;
                    })
                    .filter((w): w is { startMinute: number; endMinute: number } => w !== null),
                ...openingHours
                    .filter((h) => h.isOpen && rangeDaysOfWeek.has(h.dayOfWeek) && !(h.openMinute === 0 && h.closeMinute === 1440))
                    .map((h) => ({ startMinute: h.openMinute, endMinute: h.closeMinute })),
        ]),
    };
}

/**
 * Zmienia status rezerwacji (COMPLETED, CANCELLED, NO_SHOW, CONFIRMED).
 * W przypadku NO_SHOW nalicza ostrzeżenie z uwzględnieniem limitu z SalonSettings.
 */
export async function updateAppointmentStatus(
    reservationId: string,
    newStatus: ReservationStatus,
    options?: {
        internalNotes?: string;
        cancellationReason?: string;
    }
) {
    const adminUser = await assertPermission("MANAGE_APPOINTMENTS");

    if (newStatus === "COMPLETED") {
        return { error: "Wizytę zamyka się przez „Rozlicz” (kasa) — wtedy powstaje prawidłowy zapis płatności." };
    }

    try {
        const reservation = await prisma.reservation.findUnique({
            where: { id: reservationId },
            include: { user: true },
        });

        if (!reservation) {
            return { error: "Nie znaleziono rezerwacji." };
        }

        const oldStatus = reservation.status;
        let cancelRefund: CancellationRefund = { status: "NONE" };

        if (newStatus === "NO_SHOW") {
            const res = await recordNoShowIncident({
                reservationId,
                adminUserId: adminUser?.id,
                notes: options?.internalNotes,
            });
            if (!res.success) return { error: res.error || "Nie udało się oznaczyć nieobecności." };
        } else if (oldStatus === "NO_SHOW" && newStatus === "CONFIRMED") {
            const res = await revertNoShowIncident({ reservationId, actorUserId: adminUser.id });
            if (!res.success) return { error: res.error || "Nie udało się cofnąć nieobecności." };
        } else {
            await prisma.$transaction(async (tx) => {
                await tx.reservation.update({
                    where: { id: reservationId },
                    data: {
                        status: newStatus,
                        ...(newStatus === "IN_PROGRESS" ? { startedAt: new Date() } : newStatus === "CONFIRMED" ? { startedAt: null } : {}),
                        ...(options?.internalNotes !== undefined ? { internalNotes: options.internalNotes } : {}),
                        ...(options?.cancellationReason !== undefined ? { cancellationReason: options.cancellationReason } : {}),
                    },
                });
                await recordAuditLog({
                    tx,
                    userId: adminUser.id,
                    action: `APPOINTMENT_STATUS_${newStatus}`,
                    entity: "Reservation",
                    entityId: reservationId,
                    oldValues: { status: oldStatus },
                    newValues: { status: newStatus, cancellationReason: options?.cancellationReason ?? null },
                    reason: `Zmiana statusu w kalendarzu: ${oldStatus} -> ${newStatus} (Klient: ${reservation.user.fullName})`,
                });
            });
        }

        if (newStatus === "CANCELLED" && oldStatus !== "CANCELLED") {
            await supersedeChangeOffers(reservationId).catch((e) => console.error("Błąd unieważniania propozycji zmiany:", e));
            try {
                await revertSubscriptionUsage(reservationId);
            } catch (revertErr) {
                console.error("Błąd przywracania benefitu VIP po anulowaniu w kalendarzu:", revertErr);
            }

            try {
                const formatterDate = new Intl.DateTimeFormat("en-CA", {
                    timeZone: "Europe/Warsaw",
                    year: "numeric",
                    month: "2-digit",
                    day: "2-digit",
                });
                const formatterTime = new Intl.DateTimeFormat("en-GB", {
                    timeZone: "Europe/Warsaw",
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false,
                });

                const { notifyWaitlistOnSlotFreed } = await import("@/lib/waitlist");
                await notifyWaitlistOnSlotFreed({
                    barberId: reservation.barberId,
                    date: formatterDate.format(new Date(reservation.startTime)),
                    time: formatterTime.format(new Date(reservation.startTime)),
                    startTimeIso: new Date(reservation.startTime).toISOString(),
                    endTimeIso: new Date(reservation.endTime).toISOString(),
                });
            } catch (waitlistErr) {
                console.error("Błąd powiadomienia waitlist w panelu admina:", waitlistErr);
            }

            const refund = await refundOnlineCancellation({
                reservationId,
                reason: `Odwołanie przez salon${options?.cancellationReason ? `: ${options.cancellationReason}` : ""}`,
                actorUserId: adminUser.id,
            });
            await notifyEvent("CANCELLED_BY_SALON", { reservationId, actorUserId: adminUser.id, reason: options?.cancellationReason ?? null, refund });
            cancelRefund = refund;
        }

        revalidatePath("/admin/calendar");
        revalidatePath("/admin/transactions");
        revalidatePath("/admin");
        revalidatePath("/admin/users");
        revalidatePath("/admin/reports");
        revalidatePath("/profile/appointments");
        return { success: true, refund: cancelRefund };
    } catch (error) {
        console.error("Błąd podczas aktualizacji statusu wizyty:", error);
        return { error: "Wystąpił błąd podczas zmiany statusu wizyty." };
    }
}

/**
 * Aktualizuje notatki wewnętrzne do rezerwacji bez zmiany statusu.
 */
export async function updateAppointmentNotes(reservationId: string, internalNotes: string) {
    await assertPermission("MANAGE_APPOINTMENTS");

    try {
        await prisma.reservation.update({
            where: { id: reservationId },
            data: { internalNotes },
        });

        revalidatePath("/admin/calendar");
        return { success: true };
    } catch (error) {
        console.error("Błąd podczas aktualizacji notatek:", error);
        return { error: "Nie udało się zapisać notatek do wizyty." };
    }
}

export interface ManualAppointmentInput {
    date: string;
    time: string;
    barberId: string;
    serviceIds: string[];
    customerType: "existing" | "new" | "guest";
    existingUserId?: string;
    newCustomer?: {
        firstName: string;
        lastName?: string;
        phone?: string;
        email?: string;
    };
    guestCustomer?: {
        name?: string;
        phone?: string;
        notes?: string;
    };
    paymentMethod: "ON_SITE" | "ONLINE";
    isPaid: boolean;
    internalNotes?: string;
    source?: "WALK_IN" | "PHONE" | "DESK";
    allowOutOfHours?: boolean;
    extendShiftToFit?: boolean;
    discountCode?: string;
}

/**
 * Ręczne dodawanie wizyty bezpośrednio z poziomu kalendarza salonu (Walk-in / Telefon / Gość).
 * Zabezpieczone transakcyjną blokadą doradczą pg_advisory_xact_lock (lib/db/locks.ts)
 * z weryfikacją kolizji grafiku, przerw, blokad, urlopów, fotela oraz rejestracją w AuditLog.
 */
export async function createManualAppointment(data: ManualAppointmentInput) {
    const adminUser = await assertPermission("MANAGE_APPOINTMENTS");

    if (!data.date || !data.time || !data.barberId || !data.serviceIds || data.serviceIds.length === 0) {
        return { error: "Wypełnij wszystkie wymagane pola (data, godzina, fryzjer, co najmniej jedna usługa)." };
    }

    try {
        let booked: { userId: string; start: Date; end: Date } | null = null;
        const out = await withBarberDayLock(data.barberId, data.date, async (tx) => {
            const services = await tx.service.findMany({
                where: { id: { in: data.serviceIds }, isActive: true },
                include: {
                    barberOverrides: {
                        where: { barberId: data.barberId },
                        take: 1,
                    },
                    addonFor: { select: { id: true } },
                },
            });

            if (services.length === 0) {
                return { error: "Nie wybrano poprawnych aktywnych usług." };
            }
            const addonError = validateAddonSelection(services);
            if (addonError) {
                return { error: addonError };
            }

            const quote = quoteBooking({
                services: services.map((s) => ({ ...s, override: s.barberOverrides?.[0] ?? null })),
                promotions: await getActiveServicePromotions({ includeUpcoming: true }),
                startTime: parseWarsawTimeToUTC(data.date, data.time),
            });
            const totalPrice = quote.totalPrice;
            const requiredMinutes = quote.blockMinutes;

            const startTime = parseWarsawTimeToUTC(data.date, data.time);
            const endTime = new Date(startTime.getTime() + requiredMinutes * 60 * 1000);

            const barber = await tx.barber.findUnique({
                where: { id: data.barberId },
                select: { id: true, name: true, isActive: true },
            });

            if (!barber || !barber.isActive) {
                return { error: "Wybrany fryzjer nie istnieje lub jest nieaktywny." };
            }

            const dayOfWeek = isoDayOfWeekFromKey(data.date);
            const daily = await getBarberDailySchedule(data.barberId, data.date);
            const isWorking = daily.workHours !== null;
            const workStart = daily.workHours?.startMinute ?? 0;
            const workEnd = daily.workHours?.endMinute ?? 0;

            const startMinInWarsaw = getMinutesFromDate(startTime);
            const endMinInWarsaw = getMinutesFromDate(endTime);

            const outOfHours = !isWorking || startMinInWarsaw < workStart || endMinInWarsaw > workEnd;
            const overrunOnly = isWorking && startMinInWarsaw >= workStart && endMinInWarsaw > workEnd;
            let extendShiftTo: number | null = null;
            if (outOfHours && data.extendShiftToFit && overrunOnly) {
                const opening = openingForDay(await getSalonOpeningHours(), dayOfWeek);
                const closing = opening.isOpen ? opening.closeMinute : workEnd;
                if (endMinInWarsaw > closing) {
                    return { error: `Wizyta kończyłaby się po zamknięciu salonu (${minutesToTimeString(closing)}).` };
                }
                extendShiftTo = extendedShiftEnd(endMinInWarsaw, closing);
            } else if (outOfHours && !data.allowOutOfHours) {
                return {
                    code: "OUT_OF_HOURS" as const,
                    error: !isWorking
                        ? `Fryzjer ${barber.name} nie pracuje w tym dniu. Potwierdź wizytę poza godzinami, jeśli jest uzgodniona.`
                        : `Wizyta wykracza poza godziny pracy fryzjera (${minutesToTimeString(workStart)} - ${minutesToTimeString(workEnd)}). Potwierdź wizytę poza godzinami, jeśli jest uzgodniona.`,
                };
            }

            const brk = daily.breaks.find((b) => b.endMinute > b.startMinute && startMinInWarsaw < b.endMinute && endMinInWarsaw > b.startMinute);
            if (brk) {
                return {
                    error: `Wybrany termin nachodzi na przerwę fryzjera (${minutesToTimeString(brk.startMinute)} - ${minutesToTimeString(brk.endMinute)}).`,
                };
            }

            const dayOff = await tx.barberDayOff.findFirst({
                where: {
                    barberId: data.barberId,
                    startDate: { lte: endTime },
                    endDate: { gte: startTime },
                },
            });
            if (dayOff) {
                return { error: `Fryzjer ma w tym terminie zaplanowany dzień wolny / urlop (${dayOff.reason || "Urlop"}).` };
            }

            const blockedInfo = await getBlockedRangesForTarget({
                dateStr: data.date,
                dayOfWeek,
                barberId: data.barberId,
            });

            if (blockedInfo.isHoliday) {
                return { error: `Salon jest nieczynny w ten dzień (${blockedInfo.holidayName || "Święto"}).` };
            }

            const activeBlock = blockedInfo.blockedRanges.find(
                (b) => startMinInWarsaw < b.endMinute && endMinInWarsaw > b.startMinute
            );
            if (activeBlock) {
                return { error: `Termin jest objęty blokadą salonu: ${activeBlock.reason}.` };
            }

            const collision = await tx.reservation.findFirst({
                where: {
                    barberId: data.barberId,
                    status: { in: ["CONFIRMED", "PENDING_PAYMENT", "IN_PROGRESS"] },
                    startTime: { lt: endTime },
                    endTime: { gt: startTime },
                },
                include: { user: { select: { fullName: true } } },
            });

            if (collision) {
                return {
                    error: `Kolizja terminów! W tych godzinach istnieje już inna potwierdzona wizyta (Klient: ${collision.user.fullName || "Rezerwacja"}).`,
                };
            }

            let userId: string;
            let userIsGuest = false;

            if (data.customerType === "existing") {
                if (!data.existingUserId) {
                    return { error: "Wybierz klienta z listy." };
                }
                const existingUser = await tx.user.findUnique({ where: { id: data.existingUserId } });
                if (!existingUser) {
                    return { error: "Wybrany klient nie istnieje w bazie." };
                }
                const restriction = await checkClientBarberRestriction(existingUser.id, data.barberId);
                if (restriction.isRestricted) {
                    return {
                        error: restriction.reason || "Wybrany fryzjer posiada regułę zakazu obsługi tego klienta.",
                    };
                }
                userId = existingUser.id;
                userIsGuest = existingUser.isGuest;
            } else {
                const isWalkInGuest = data.customerType === "guest";
                const source = isWalkInGuest ? data.guestCustomer : data.newCustomer;
                const firstName = isWalkInGuest
                    ? data.guestCustomer?.name?.trim() || data.newCustomer?.firstName?.trim() || "Klient z ulicy"
                    : data.newCustomer?.firstName?.trim();

                if (!firstName) {
                    return { error: "Podaj co najmniej imię nowego klienta." };
                }

                const lastName = isWalkInGuest ? "" : data.newCustomer?.lastName?.trim() || "";
                const cleanPhone = normalizePlPhoneBody(source?.phone || data.newCustomer?.phone);
                const cleanEmail = isWalkInGuest ? null : data.newCustomer?.email?.trim().toLowerCase() || null;

                let customer = cleanPhone ? await findActiveCustomerByPhone(tx, cleanPhone) : null;

                if (!customer && cleanEmail) {
                    customer = await tx.user.findUnique({ where: { email: cleanEmail } });
                }

                if (customer) {
                    if (customer.isArchived) {
                        return { error: "Klient o tym adresie e-mail jest zarchiwizowany. Przywróć konto w kartotece klientów." };
                    }
                    const restriction = await checkClientBarberRestriction(customer.id, data.barberId);
                    if (restriction.isRestricted) {
                        return {
                            error: restriction.reason || "Wybrany fryzjer posiada regułę zakazu obsługi tego klienta.",
                        };
                    }
                } else {
                    customer = await tx.user.create({
                        data: {
                            firstName,
                            lastName,
                            fullName: `${firstName} ${lastName}`.trim(),
                            phonePrefix: "+48",
                            phoneBody: cleanPhone ?? "",
                            email: cleanEmail,
                            role: "USER",
                            isGuest: cleanEmail === null,
                        },
                    });
                }

                userId = customer.id;
                userIsGuest = customer.isGuest;
            }

            let finalLines = quote.lines;
            let finalTotal = totalPrice;
            let discount: { id: string; code: string; amount: number } | null = null;
            if (data.discountCode && normalizeDiscountCode(data.discountCode)) {
                const pre = await checkDiscountCode(data.discountCode, userId, tx);
                if (!pre.ok) return { code: "DISCOUNT_CODE" as const, error: `Kod rabatowy: ${codeMessageForStaff(pre.error)}` };
                await lockDiscountCode(tx, pre.code.id);
                const checked = await checkDiscountCode(data.discountCode, userId, tx);
                if (!checked.ok) return { code: "DISCOUNT_CODE" as const, error: `Kod rabatowy: ${codeMessageForStaff(checked.error)}` };
                const applied = applyCode(quote, checked.code.rule);
                if (applied.codeDiscount <= 0) {
                    return { code: "DISCOUNT_CODE" as const, error: applied.promotionsBetter ? PROMOTIONS_BETTER : "Kod nie obniża ceny tej wizyty." };
                }
                finalLines = applied.lines;
                finalTotal = applied.totalPrice;
                discount = { id: checked.code.id, code: checked.code.code, amount: applied.codeDiscount };
            }

            const newReservation = await tx.reservation.create({
                data: {
                    userId,
                    barberId: data.barberId,
                    startTime,
                    endTime,
                    totalPrice: finalTotal,
                    status: "CONFIRMED",
                    paymentMethod: data.paymentMethod,
                    paymentStatus: data.isPaid ? "PAID" : "PENDING",
                    internalNotes:
                        [data.internalNotes?.trim(), discount ? `Kod rabatowy ${discount.code}: −${discount.amount.toFixed(2)} zł` : null].filter(Boolean).join(" · ") || null,
                    services: {
                        create: quoteLinesToReservationServices(finalLines),
                    },
                    ...(discount ? { discountRedemption: { create: { codeId: discount.id, userId, amount: discount.amount } } } : {}),
                },
            });

            if (extendShiftTo !== null) {
                const existing = await tx.barberDayOverride.findUnique({
                    where: { barberId_date: { barberId: data.barberId, date: data.date } },
                });
                if (existing) {
                    await tx.barberDayOverride.update({
                        where: { id: existing.id },
                        data: { isWorking: true, endMinute: Math.max(existing.endMinute, extendShiftTo), templateId: null },
                    });
                } else {
                    await tx.barberDayOverride.create({
                        data: { barberId: data.barberId, date: data.date, isWorking: true, startMinute: workStart, endMinute: extendShiftTo },
                    });
                }
                await recordAuditLog({
                    tx,
                    userId: adminUser.id,
                    action: "SHIFT_EXTENDED_FOR_WALK_IN",
                    entity: "BarberDayOverride",
                    entityId: `${data.barberId}:${data.date}`,
                    oldValues: { endMinute: workEnd },
                    newValues: { endMinute: extendShiftTo, reservationId: newReservation.id, overtimeMinutes: endMinInWarsaw - workEnd },
                    reason: `Walk-in po końcu zmiany: +${endMinInWarsaw - workEnd} min (do ${minutesToTimeString(extendShiftTo)})`,
                });
            }

            if (data.isPaid) {
                try {
                    await ensureAppointmentTransaction(newReservation.id, {
                        client: tx,
                        paymentMethod: data.paymentMethod,
                        paymentType: data.paymentMethod === "ONLINE" ? "CARD" : "CASH",
                        notes: data.customerType === "guest" || data.source === "WALK_IN"
                            ? "Ręczna wizyta na miejscu (Walk-in)"
                            : "Ręczna rezerwacja w salonie",
                    });
                } catch (txErr) {
                    console.error("Błąd rejestracji transakcji dla ręcznej rezerwacji:", txErr);
                }
            }

            await recordAuditLog({
                tx,
                userId: adminUser.id,
                action: data.source === "WALK_IN" ? "APPOINTMENT_WALK_IN_CREATED" : "APPOINTMENT_MANUAL_CREATED",
                entity: "Reservation",
                entityId: newReservation.id,
                newValues: {
                    source: data.source ?? "MANUAL",
                    barberId: data.barberId,
                    date: data.date,
                    time: data.time,
                    startTime: startTime.toISOString(),
                    endTime: endTime.toISOString(),
                    totalPrice: finalTotal,
                    ...(discount ? { discountCode: discount.code, codeDiscount: discount.amount } : {}),
                    isPaid: data.isPaid,
                    paymentMethod: data.paymentMethod,
                    customerType: data.customerType,
                    isGuest: userIsGuest,
                    userId,
                    ...(outOfHours && extendShiftTo === null ? { outOfHours: true } : {}),
                    ...(extendShiftTo !== null ? { shiftExtendedTo: minutesToTimeString(extendShiftTo) } : {}),
                },
                reason: data.customerType === "guest" || data.source === "WALK_IN"
                    ? "Wizyta Walk-in (Klient z ulicy)"
                    : data.source === "PHONE"
                    ? "Rezerwacja telefoniczna"
                    : "Ręczne dodanie wizyty w kalendarzu",
            });

            revalidatePath("/admin/calendar");
            revalidatePath("/admin/transactions");
            revalidatePath("/admin");
            revalidatePath("/admin/users");
            revalidatePath("/admin/reports");

            booked = { userId, start: startTime, end: endTime };
            return { success: true, reservationId: newReservation.id };
        });
        const taken = booked as { userId: string; start: Date; end: Date } | null;
        if (taken) {
            const { settleWaitlistAfterBooking } = await import("@/lib/waitlist");
            await settleWaitlistAfterBooking({ barberId: data.barberId, ...taken }).catch(() => undefined);
        }
        return out;
    } catch (error) {
        console.error("Błąd podczas ręcznego dodawania wizyty:", error);
        return {
            error: error instanceof Error ? error.message : "Wystąpił błąd podczas zapisywania wizyty w kalendarzu.",
        };
    }
}

/**
 * Wyszukuje klientów z bazy danych do autouzupełniania w formularzu ręcznego dodawania wizyty.
 */
export async function searchCustomers(query: string) {
    await assertPermission("VIEW_CUSTOMERS");

    if (!query || query.trim().length === 0) return [];

    const clean = query.trim();

    return prisma.user.findMany({
        where: {
            isArchived: false,
            OR: [
                { fullName: { contains: clean, mode: "insensitive" } },
                { firstName: { contains: clean, mode: "insensitive" } },
                { lastName: { contains: clean, mode: "insensitive" } },
                { email: { contains: clean, mode: "insensitive" } },
                { phoneBody: { contains: clean, mode: "insensitive" } },
            ],
        },
        select: {
            id: true,
            fullName: true,
            email: true,
            phonePrefix: true,
            phoneBody: true,
            avatarUrl: true,
            noShowCount: true,
            isBlocked: true,
        },
        orderBy: { fullName: "asc" },
        take: 15,
    });
}

/**
 * Pobiera listę aktywnych usług do formularza ręcznego dodawania wizyty w kalendarzu.
 */
export async function getCalendarServices() {
    await assertPermission("VIEW_SALON_CALENDAR");

    const services = await prisma.service.findMany({
        where: { isActive: true },
        select: {
            id: true,
            name: true,
            price: true,
            duration: true,
            bufferTime: true,
            category: true,
            imageUrl: true,
            isAddon: true,
            barbers: { select: { id: true } },
        },
        orderBy: { name: "asc" },
    });

    return services.map((s) => ({
        ...s,
        price: Number(s.price),
    }));
}

/**
 * "Spóźnienie +N min" z kalendarza: przesuwa dzisiejsze nierozpoczęte wizyty barbera i powiadamia klientów.
 */
export async function markBarberRunningLateAction(barberId: string, minutes: number = 15) {
    const user = await assertPermission("MANAGE_APPOINTMENTS");

    try {
        const result = await shiftBarberDayForDelay({ barberId, minutes, actorUserId: user.id, source: "CALENDAR" });
        revalidatePath("/admin/calendar");
        revalidatePath("/staff/my-chair");
        revalidatePath("/admin");
        return { success: true as const, data: result };
    } catch (error) {
        console.error("Błąd przesunięcia wizyt (spóźnienie):", error);
        return { error: error instanceof Error ? error.message : "Nie udało się przesunąć wizyt." };
    }
}

export interface CalendarSearchHit {
    reservationId: string;
    date: string;
    time: string;
    barberId: string;
    barberName: string;
    clientName: string;
    clientPhone: string;
    status: ReservationStatus;
    isPast: boolean;
}

/**
 * Wyszukiwanie wizyt w kalendarzu po imieniu i nazwisku, fragmencie telefonu albo e-mailu.
 * Zwraca najpierw nadchodzące wizyty (rosnąco), potem z ostatnich 30 dni.
 */
export async function searchCalendarAppointmentsAction(
    raw: string
): Promise<{ data?: CalendarSearchHit[]; error?: string }> {
    await assertPermission("VIEW_SALON_CALENDAR");
    const query = parseClientSearch(raw);
    if (!query) return { error: `Wpisz co najmniej ${CLIENT_SEARCH_MIN} znaki: imię, nazwisko, telefon lub e-mail.` };

    const now = new Date();
    const from = new Date(parseWarsawTimeToUTC(toWarsawDayKey(now), "00:00").getTime() - 30 * 86_400_000);
    const select = {
        id: true,
        startTime: true,
        status: true,
        barber: { select: { id: true, name: true } },
        user: { select: { fullName: true, phonePrefix: true, phoneBody: true } },
    } as const;
    const userWhere = clientSearchWhere(query);
    const [upcoming, recent] = await Promise.all([
        prisma.reservation.findMany({
            where: { user: userWhere, startTime: { gte: now }, status: { not: "CANCELLED" } },
            orderBy: { startTime: "asc" },
            take: 8,
            select,
        }),
        prisma.reservation.findMany({
            where: { user: userWhere, startTime: { gte: from, lt: now } },
            orderBy: { startTime: "desc" },
            take: 6,
            select,
        }),
    ]);

    const map = (r: (typeof upcoming)[number], isPast: boolean): CalendarSearchHit => ({
        reservationId: r.id,
        date: toWarsawDayKey(r.startTime),
        time: minutesToTimeString(getMinutesFromDate(r.startTime)),
        barberId: r.barber.id,
        barberName: r.barber.name,
        clientName: r.user.fullName || "Klient",
        clientPhone: `${r.user.phonePrefix} ${r.user.phoneBody}`,
        status: r.status,
        isPast,
    });
    return { data: [...upcoming.map((r) => map(r, false)), ...recent.map((r) => map(r, true))] };
}

export interface DayWaitlistItem {
    id: string;
    userName: string;
    userPhone?: string;
    barberId: string;
    barberName: string;
    preferredTimeRange: string;
    serviceNames: string[];
    status: string;
    createdAt: string;
}

/**
 * Lista oczekujących na wskazany dzień (panel boczny kalendarza).
 */
export async function getDayWaitlistAction(dateStr: string): Promise<DayWaitlistItem[]> {
    await assertPermission("VIEW_SALON_CALENDAR");
    const { getWaitlistEntries } = await import("@/lib/waitlist");
    const entries = await getWaitlistEntries({ targetDate: dateStr, statuses: ["WAITING", "OFFERED"] });

    return entries
        .map((e) => ({
            id: e.id,
            userName: e.userName,
            userPhone: e.userPhone,
            barberId: e.barberId,
            barberName: e.barberName,
            preferredTimeRange: e.preferredTimeRange,
            serviceNames: e.serviceNames,
            status: e.status,
            createdAt: e.createdAt,
        }));
}
