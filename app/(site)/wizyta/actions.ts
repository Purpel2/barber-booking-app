"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { clientIp, consumeRateLimit, rateLimitKey } from "@/lib/security/rate-limit";
import { withBarberDayLock } from "@/lib/db/locks";
import { parseWarsawTimeToUTC } from "@/lib/calendar";
import { getMinutesFromDate } from "@/lib/time-utils";
import { getBarberDayAvailability } from "@/lib/booking/availability";
import { blockMinutesFor } from "@/lib/booking/service-durations";
import { findBookingConflict } from "@/lib/booking/booking-guard";
import { getBarberDailySchedule } from "@/lib/staff/schedules";
import { getBlockedRangesForTarget } from "@/lib/calendar/blocked-slots";
import { isoDayOfWeekFromKey } from "@/lib/settings/opening-hours-shared";
import { checkClientBarberRestriction } from "@/lib/reservations/restrictions";
import { refundOnlineCancellation } from "@/lib/finance/refund-core";
import { revertSubscriptionUsage } from "@/lib/membership/subscription-benefits";
import { notifyEvent } from "@/lib/notifications/events";
import { hashOfferToken } from "@/lib/reservations/change-offer-server";
import { OFFER_ACTIVE_RESERVATION, offerState, type OfferState } from "@/lib/reservations/change-offer";

const PER_IP = { limit: 30, windowMs: 3_600_000 };
const dateFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export interface OfferView {
    state: OfferState;
    reason: string;
    current: { label: string; barberName: string; cancelled: boolean };
    services: string[];
    barbers: { id: string; name: string }[];
    defaultBarberId: string;
    paidOnline: boolean;
}

async function loadOffer(token: string) {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
    return prisma.reservationChangeOffer.findUnique({
        where: { tokenHash: hashOfferToken(token) },
        include: {
            reservation: {
                include: {
                    barber: { select: { id: true, name: true } },
                    services: {
                        include: {
                            service: {
                                select: {
                                    id: true,
                                    name: true,
                                    duration: true,
                                    bufferTime: true,
                                    barbers: { select: { id: true } },
                                    barberOverrides: { select: { barberId: true, customDuration: true, customBuffer: true } },
                                },
                            },
                        },
                    },
                    transaction: { select: { paymentMethod: true } },
                },
            },
        },
    });
}

type LoadedOffer = NonNullable<Awaited<ReturnType<typeof loadOffer>>>;

const durationServices = (o: LoadedOffer) => o.reservation.services.map((s) => s.service);

async function eligibleBarbers(o: LoadedOffer) {
    const svcs = durationServices(o);
    const barbers = await prisma.barber.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
    return barbers.filter((b) => svcs.every((s) => s.barbers.length === 0 || s.barbers.some((x) => x.id === b.id)));
}

/**
 * Dane strony propozycji zmiany terminu dla linku z tokenem: stan propozycji, powód zmiany, obecny termin i barber,
 * usługi oraz barberzy, którzy je wykonują.
 * @param token - Token z linku w wiadomości do klienta.
 * @returns Widok propozycji albo null, gdy link jest nieprawidłowy.
 */
export async function getOfferViewAction(token: string): Promise<OfferView | null> {
    const o = await loadOffer(token);
    if (!o) return null;
    const r = o.reservation;
    const barbers = await eligibleBarbers(o);
    return {
        state: offerState(o, r),
        reason: o.reason,
        current: { label: dateFmt.format(r.startTime), barberName: r.barber.name, cancelled: r.status === "CANCELLED" },
        services: r.services.map((s) => s.service.name),
        barbers,
        defaultBarberId: barbers.some((b) => b.id === r.barberId) ? r.barberId : (barbers[0]?.id ?? r.barberId),
        paidOnline: r.transaction?.paymentMethod === "ONLINE",
    };
}

/**
 * Wolne godziny wybranego barbera w danym dniu dla wizyty z propozycji (długość liczona z usług wizyty).
 * @param token - Token z linku propozycji.
 * @param barberId - Wybrany barber.
 * @param date - Dzień w formacie YYYY-MM-DD.
 * @returns Lista wolnych godzin z powodem, gdy ich brak, albo komunikat błędu.
 */
export async function getOfferSlotsAction(token: string, barberId: string, date: string): Promise<{ slots: string[]; reason: string | null } | { error: string }> {
    const o = await loadOffer(token);
    if (!o) return { error: "Link jest nieprawidłowy." };
    if (offerState(o, o.reservation).kind !== "OPEN") return { error: "Ten link nie pozwala już na zmianę terminu." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Wybierz dzień." };
    if (!(await eligibleBarbers(o)).some((b) => b.id === barberId)) return { error: "Ten barber nie wykonuje Twoich usług." };
    const day = await getBarberDayAvailability(barberId, date, blockMinutesFor(durationServices(o), barberId));
    if (!day.isWorking) return { slots: [], reason: day.reason };
    const slots = day.slots.filter((t) => !day.unavailableSlots.includes(t));
    return { slots, reason: slots.length ? null : "Brak wolnych godzin w tym dniu." };
}

type Result = { success: true; message: string } | { success: false; message: string; state?: OfferState };

async function guardRate(): Promise<string | null> {
    const rl = await consumeRateLimit(rateLimitKey("change-offer", await clientIp()), PER_IP.limit, PER_IP.windowMs);
    return rl.allowed ? null : "Zbyt wiele prób. Spróbuj za chwilę albo zadzwoń do salonu.";
}

/**
 * Przenosi wizytę na termin wybrany przez klienta z linku propozycji.
 * Pod blokadą dnia barbera sprawdza grafik, blokady i kolizje; zapis jest warunkowy, więc nie nadpisze zmian
 * wprowadzonych w międzyczasie przez salon. Po zapisie powiadamia salon i oferuje zwolniony termin liście oczekujących.
 * @param token - Token z linku propozycji.
 * @param input - Wybrany barber, dzień (YYYY-MM-DD) i godzina (HH:mm).
 * @returns Wynik z komunikatem dla klienta.
 */
export async function rescheduleByOfferAction(token: string, input: { barberId: string; date: string; time: string }): Promise<Result> {
    const limited = await guardRate();
    if (limited) return { success: false, message: limited };
    const o = await loadOffer(token);
    if (!o) return { success: false, message: "Link jest nieprawidłowy." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.time)) return { success: false, message: "Wybierz dzień i godzinę." };
    if (!(await eligibleBarbers(o)).some((b) => b.id === input.barberId)) return { success: false, message: "Ten barber nie wykonuje Twoich usług." };

    const r = o.reservation;
    const newStart = parseWarsawTimeToUTC(input.date, input.time);
    if (newStart.getTime() <= Date.now()) return { success: false, message: "Wybierz termin w przyszłości." };
    const svcs = durationServices(o);
    const block = blockMinutesFor(svcs, input.barberId);
    const serviceMinutes = svcs.reduce((a, s) => a + (s.barberOverrides.find((x) => x.barberId === input.barberId)?.customDuration ?? s.duration), 0);
    const newEnd = new Date(newStart.getTime() + block * 60_000);

    const restriction = await checkClientBarberRestriction(r.userId, input.barberId);
    if (restriction.isRestricted) return { success: false, message: restriction.reason || "Ten barber nie przyjmie tej wizyty. Wybierz innego." };

    const outcome = await withBarberDayLock(input.barberId, input.date, async (tx): Promise<Result> => {
        const fresh = await tx.reservationChangeOffer.findUnique({ where: { id: o.id }, include: { reservation: { select: { status: true, startTime: true, barberId: true } } } });
        const state = fresh ? offerState(fresh, fresh.reservation) : ({ kind: "UPDATED_BY_SALON", cancelled: true, bySalon: true } as OfferState);
        if (state.kind !== "OPEN") return { success: false, message: "Wizyta została już zaktualizowana.", state };

        const [schedule, blocked] = await Promise.all([
            getBarberDailySchedule(input.barberId, input.date),
            getBlockedRangesForTarget({ dateStr: input.date, dayOfWeek: isoDayOfWeekFromKey(input.date), barberId: input.barberId }),
        ]);
        const startMinute = getMinutesFromDate(newStart);
        const conflict = findBookingConflict({ startMinute, endMinute: startMinute + serviceMinutes, schedule, blocked });
        if (conflict) return { success: false, message: conflict };
        const clash = await tx.reservation.findFirst({
            where: { id: { not: r.id }, barberId: input.barberId, status: { in: ["CONFIRMED", "PENDING_PAYMENT", "IN_PROGRESS"] }, startTime: { lt: newEnd }, endTime: { gt: newStart } },
            select: { id: true },
        });
        if (clash) return { success: false, message: "Ten termin właśnie się zajął. Wybierz inną godzinę." };

        const moved = await tx.reservation.updateMany({
            where: { id: r.id, startTime: o.snapshotStartTime, barberId: o.snapshotBarberId, status: { in: [...OFFER_ACTIVE_RESERVATION] } },
            data: { barberId: input.barberId, startTime: newStart, endTime: newEnd, chairId: null },
        });
        if (moved.count === 0) return { success: false, message: "Wizyta została już zaktualizowana.", state: { kind: "UPDATED_BY_SALON", cancelled: false, bySalon: true } };
        await tx.reservationChangeOffer.update({ where: { id: o.id }, data: { status: "RESCHEDULED", resolvedAt: new Date() } });
        await recordAuditLog({
            tx,
            userId: r.userId,
            action: "APPOINTMENT_RESCHEDULED_BY_OFFER",
            entity: "Reservation",
            entityId: r.id,
            oldValues: { startTime: r.startTime.toISOString(), barberId: r.barberId },
            newValues: { startTime: newStart.toISOString(), barberId: input.barberId },
            reason: "Klient wybrał nowy termin po zmianie grafiku salonu",
        });
        return { success: true, message: `Nowy termin: ${dateFmt.format(newStart)}.` };
    });

    if (outcome.success) {
        await notifyEvent("RESCHEDULED_BY_CLIENT", { reservationId: r.id, actorUserId: r.userId, previousStartTime: r.startTime });
        const { offerFreedReservationSlot, settleWaitlistAfterBooking } = await import("@/lib/waitlist");
        await offerFreedReservationSlot({ barberId: r.barberId, startTime: r.startTime, endTime: r.endTime });
        await settleWaitlistAfterBooking({ barberId: input.barberId, start: newStart, end: newEnd, userId: r.userId }).catch(() => undefined);
        revalidatePath("/admin/calendar");
        revalidatePath("/profile");
    }
    return outcome;
}

/**
 * Odwołuje wizytę z linku propozycji bez opłat za późne odwołanie.
 * Cofa wykorzystanie pakietu VIP, zwraca płatność online, powiadamia salon i oferuje termin liście oczekujących.
 * @param token - Token z linku propozycji.
 * @returns Wynik z komunikatem dla klienta (w tym informacją o zwrocie).
 */
export async function cancelByOfferAction(token: string): Promise<Result> {
    const limited = await guardRate();
    if (limited) return { success: false, message: limited };
    const o = await loadOffer(token);
    if (!o) return { success: false, message: "Link jest nieprawidłowy." };
    const r = o.reservation;
    const state = offerState(o, r);
    if (state.kind !== "OPEN") return { success: false, message: "Wizyta została już zaktualizowana.", state };

    const cancelled = await prisma.$transaction(async (tx) => {
        const res = await tx.reservation.updateMany({
            where: { id: r.id, startTime: o.snapshotStartTime, barberId: o.snapshotBarberId, status: { in: [...OFFER_ACTIVE_RESERVATION] } },
            data: { status: "CANCELLED", cancellationReason: `Odwołane przez klienta po zmianie grafiku salonu (bez opłat): ${o.reason}`.slice(0, 500) },
        });
        if (res.count === 0) return false;
        await tx.reservationChangeOffer.update({ where: { id: o.id }, data: { status: "CANCELLED", resolvedAt: new Date() } });
        await recordAuditLog({
            tx,
            userId: r.userId,
            action: "APPOINTMENT_CANCELLED_BY_OFFER",
            entity: "Reservation",
            entityId: r.id,
            oldValues: { status: r.status },
            newValues: { status: "CANCELLED", lateCancelPolicy: "WAIVED" },
            reason: "Klient odwołał wizytę po zmianie grafiku salonu",
        });
        return true;
    });
    if (!cancelled) return { success: false, message: "Wizyta została już zaktualizowana.", state: { kind: "UPDATED_BY_SALON", cancelled: false, bySalon: true } };

    await revertSubscriptionUsage(r.id).catch(() => false);
    const refund = await refundOnlineCancellation({ reservationId: r.id, reason: "Odwołanie po zmianie grafiku salonu — pełny zwrot", actorUserId: r.userId });
    await notifyEvent("CANCELLED_BY_CLIENT", { reservationId: r.id, actorUserId: r.userId, reason: "Zmiana grafiku salonu", refund });
    const { offerFreedReservationSlot } = await import("@/lib/waitlist");
    await offerFreedReservationSlot({ barberId: r.barberId, startTime: r.startTime, endTime: r.endTime });
    revalidatePath("/admin/calendar");
    revalidatePath("/profile");
    return {
        success: true,
        message:
            refund.status === "REFUNDED"
                ? `Wizyta odwołana. Zwrot ${refund.amount.toFixed(2).replace(".", ",")} zł wróci na Twoje konto w ciągu 5–10 dni roboczych.`
                : refund.status === "FAILED"
                  ? "Wizyta odwołana. Zwrot zlecimy ręcznie — salon się z Tobą skontaktuje."
                  : "Wizyta odwołana bez opłat.",
    };
}
