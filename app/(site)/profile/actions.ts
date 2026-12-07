"use server";

import { prisma } from "@/lib/prisma";
import { createClient } from "@/utils/supabase/server";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { cache } from "react";
import { parseWarsawTimeToUTC } from "@/lib/calendar";
import { withBarberDayLock } from "@/lib/db/locks";
import { getActiveReservationBlockCondition } from "@/lib/reservations/pending-expiration";
import {
    fetchClientGdprDataPackage,
    generatePrintableGdprHtml,
    executeAnonymizeUserAccount,
} from "@/lib/admin/gdpr-tools";
import { evaluateNoShowState } from "@/lib/reservations/no-show";
import { revertSubscriptionUsage } from "@/lib/membership/subscription-benefits";
import { notifyEvent } from "@/lib/notifications/events";
import { refundOnlineCancellation } from "@/lib/finance/refund-core";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { validatePhone } from "@/lib/validation/phone";
import { restoreAbuseHistory } from "@/lib/clients/abuse-ledger";
import { applyLateCancellationPolicy, decideLateCancel, isLateCancellation, lateCancelNotice, type LateCancelOutcome } from "@/lib/reservations/late-cancel";
import { checkRateLimits } from "@/lib/security/rate-limit";
import { getClientBookingLeadMinutes } from "@/lib/booking/availability";
import { getBarberDailySchedule } from "@/lib/staff/schedules";
import { getBlockedRangesForTarget } from "@/lib/calendar/blocked-slots";
import { findBookingConflict } from "@/lib/booking/booking-guard";
import { isoDayOfWeekFromKey } from "@/lib/settings/opening-hours-shared";
import { getMinutesFromDate } from "@/lib/time-utils";

/**
 * Funkcja getProfileData pobiera dane profilu zalogowanego użytkownika z bazy danych.
 * @returns Zwraca obiekt zawierający dane użytkownika, jego rezerwacje, dostępnych barberów oraz aktywną subskrypcję, lub null w przypadku błędów.
 * @throws Błąd, jeśli użytkownik nie jest zalogowany lub wystąpi problem z pobraniem danych z bazy.
 */
export const getProfileData = cache(async () => {
    try {
        const supabase = await createClient();
        const {
            data: { user: authUser },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !authUser) {
            return null;
        }

        const [dbUser, reservations, barbers, activeSubscription, salonSettings] = await Promise.all([
            prisma.user.findUnique({
                where: { id: authUser.id },
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    fullName: true,
                    email: true,
                    avatarUrl: true,
                    phonePrefix: true,
                    phoneBody: true,
                    createdAt: true,
                    noShowCount: true,
                    noShowBypass: true,
                    lastNoShowAt: true,
                    isBlocked: true,
                    favoriteBarberId: true,
                    favoriteBarber: {
                        select: { id: true, name: true, role: true, imageUrl: true }
                    }
                },
            }),
            prisma.reservation.findMany({
                where: { userId: authUser.id },
                omit: { internalNotes: true },
                include: {
                    barber: { select: { id: true, name: true, role: true, imageUrl: true } },
                    review: { select: { id: true } },
                    subscriptionUsage: { select: { benefitType: true } },
                    services: {
                        select: {
                            id: true,
                            duration: true,
                            priceAtBooking: true,
                            service: {
                                select: { id: true, name: true, imageUrl: true },
                            },
                        },
                    },
                },
                orderBy: { startTime: "desc" },
            }),
            prisma.barber.findMany({
                where: { isActive: true },
                select: { id: true, name: true, role: true, imageUrl: true },
                orderBy: { name: "asc" }
            }),
            prisma.userSubscription.findFirst({
                where: {
                    userId: authUser.id,
                    status: { in: ["ACTIVE", "PAUSED", "CANCELED"] },
                    expiresAt: { gt: new Date() }
                },
                include: { plan: true },
                orderBy: { createdAt: "desc" }
            }),
            prisma.salonSettings.findUnique({
                where: { id: "default" },
            }),
        ]);

        const noShowEvaluation = dbUser
            ? evaluateNoShowState({
                  noShowCount: dbUser.noShowCount,
                  lastNoShowAt: dbUser.lastNoShowAt,
                  noShowBypass: dbUser.noShowBypass,
                  isBlocked: dbUser.isBlocked,
                  expirationDays: salonSettings?.noShowExpirationDays,
                  enforceOnlineOnStrikes: salonSettings?.enforceOnlineOnStrikes,
              })
            : null;

        return { user: dbUser, reservations, barbers, activeSubscription, noShowEvaluation };
    } catch (err: unknown) {
        unstable_rethrow(err);
        console.error("Błąd getProfileData:", err);
        return null;
    }
});

/**
 *  Funkcja getUserReservations pobiera rezerwacje zalogowanego użytkownika z bazy danych.
 *  @returns Zwraca obiekt zawierający status sukcesu oraz dane rezerwacji.
 *  @throws Błąd, jeśli użytkownik nie jest zalogowany lub wystąpi problem z pobraniem danych z bazy.
 */
export async function getUserReservations() {
    try {
        const supabase = await createClient();
        const {
            data: { user: authUser },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !authUser) {
            return { success: false, requiresAuth: true, data: [] };
        }

        const reservations = await prisma.reservation.findMany({
            where: { userId: authUser.id },
            omit: { internalNotes: true },
            include: {
                barber: { select: { id: true, name: true, role: true, imageUrl: true } },
                services: {
                    select: {
                        id: true,
                        duration: true,
                        priceAtBooking: true,
                        service: {
                            select: { name: true },
                        },
                    },
                },
            },
            orderBy: { startTime: "desc" },
        });

        return { success: true, data: reservations };
    } catch (err: unknown) {
        console.error("Błąd getUserReservations:", err);
        return { success: false, data: [] };
    }
}

/**
 * Funkcja cancelReservation umożliwia użytkownikowi anulowanie swojej rezerwacji w bazie danych.
 * @param reservationId - ID rezerwacji do anulowania.
 * @returns Zwraca obiekt zawierający status sukcesu oraz komunikat o wyniku operacji.
 * @throws Błąd, jeśli użytkownik nie jest zalogowany lub wystąpi problem z anulowaniem rezerwacji.
 */
export async function cancelReservation(reservationId: string, cancellationReason?: string) {
    try {
        const supabase = await createClient();
        const {
            data: { user: authUser },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !authUser) {
            return { success: false, message: "Musisz być zalogowany." };
        }

        const reservation = await prisma.reservation.findFirst({
            where: {
                id: reservationId,
                userId: authUser.id,
            },
            select: { id: true, startTime: true, endTime: true, barberId: true, status: true },
        });

        if (!reservation) {
            return { success: false, message: "Nie znaleziono rezerwacji lub brak uprawnień." };
        }

        if (reservation.status === "CANCELLED") {
            return { success: false, message: "Ta rezerwacja została już anulowana." };
        }

        const now = new Date();
        const diffMs = new Date(reservation.startTime).getTime() - now.getTime();
        const diffHours = diffMs / (1000 * 60 * 60);

        const settings = await prisma.salonSettings.findUnique({ where: { id: "default" } });
        const minCancelHours = settings?.minCancelHours ?? 1;
        const maxStrikes = settings?.maxNoShowStrikes ?? 3;

        if (diffHours <= 0) {
            return { success: false, message: "Wizyta już się rozpoczęła. Skontaktuj się z salonem." };
        }
        const late = isLateCancellation(new Date(reservation.startTime), now, minCancelHours);

        const reason = cancellationReason?.trim().slice(0, 300) || "Odwołana przez klienta online";
        const cancelled = await prisma.$transaction(async (tx) => {
            const res = await tx.reservation.updateMany({
                where: { id: reservation.id, status: { in: ["CONFIRMED", "PENDING_PAYMENT"] } },
                data: { status: "CANCELLED", cancellationReason: reason },
            });
            if (res.count === 0) return null;
            const policy = await applyLateCancellationPolicy(tx, { userId: authUser.id, late, maxStrikes, now });
            await recordAuditLog({
                tx,
                userId: authUser.id,
                action: "APPOINTMENT_CANCELLED_BY_CLIENT",
                entity: "Reservation",
                entityId: reservation.id,
                oldValues: { status: reservation.status },
                newValues: { status: "CANCELLED", cancellationReason: reason, lateCancel: policy.outcome, strikeCount: policy.strikeCount ?? null },
                reason,
            });
            return policy;
        });
        if (!cancelled) {
            return { success: false, message: "Tej wizyty nie można już odwołać online — skontaktuj się z salonem." };
        }

        try {
            await revertSubscriptionUsage(reservation.id);
        } catch (vipRevertErr) {
            console.error("Błąd przywracania limitu VIP po anulowaniu wizyty:", vipRevertErr);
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
            console.error("Błąd powiadomienia waitlist po anulowaniu:", waitlistErr);
        }

        const refund = await refundOnlineCancellation({
            reservationId: reservation.id,
            reason: late ? `Odwołanie przez klienta < ${minCancelHours} h przed wizytą (${cancelled.outcome})` : `Odwołanie przez klienta ≥ ${minCancelHours} h przed wizytą`,
            actorUserId: null,
        });

        if (cancelled.outcome === "STRIKE") {
            await prisma.notification
                .create({
                    data: {
                        userId: authUser.id,
                        type: "WARNING",
                        title: cancelled.blocked ? `Konto zablokowane: ${maxStrikes} ostrzeżenia` : `Ostrzeżenie: odwołanie po terminie (${cancelled.strikeCount}/${maxStrikes})`,
                        message: cancelled.blocked
                            ? "Kolejne odwołanie po terminie zablokowało nowe rezerwacje online. Skontaktuj się z salonem."
                            : `Wizyta odwołana później niż ${minCancelHours} h przed terminem. To kolejne takie odwołanie, więc doliczyliśmy ostrzeżenie.`,
                        linkUrl: "/profile",
                    },
                })
                .catch(() => undefined);
        }

        await notifyEvent("CANCELLED_BY_CLIENT", { reservationId: reservation.id, actorUserId: authUser.id, reason: cancellationReason?.trim() || null, refund });

        revalidatePath("/profile");
        revalidatePath("/reservations");
        revalidatePath("/admin/calendar");

        const strikeNote = cancelled.outcome === "STRIKE" ? ` Naliczono ostrzeżenie (${cancelled.strikeCount}/${maxStrikes}).` : "";
        return {
            success: true,
            refund: refund.status,
            lateCancel: cancelled.outcome,
            message:
                (refund.status === "REFUNDED"
                    ? `Rezerwacja anulowana. Zwrot ${refund.amount.toFixed(2).replace(".", ",")} zł wróci na Twoje konto w ciągu 5–10 dni roboczych.`
                    : refund.status === "FAILED"
                      ? "Rezerwacja anulowana. Zwrot płatności online zrealizujemy ręcznie — salon został powiadomiony."
                      : "Rezerwacja została pomyślnie anulowana.") + strikeNote,
        };
    } catch (err: unknown) {
        console.error("Błąd cancelReservation:", err);
        return { success: false, message: "Wystąpił błąd podczas anulowania wizyty." };
    }
}

/** Podgląd skutków odwołania wizyty dla okna potwierdzenia (ta sama decyzja co w `cancelReservation`). */
export async function previewCancellationAction(
    reservationId: string
): Promise<{ success: boolean; outcome?: LateCancelOutcome; notice?: string | null; paidOnline?: boolean; message?: string }> {
    const supabase = await createClient();
    const {
        data: { user: authUser },
    } = await supabase.auth.getUser();
    if (!authUser) return { success: false, message: "Musisz być zalogowany." };

    const [reservation, user, settings] = await Promise.all([
        prisma.reservation.findFirst({ where: { id: reservationId, userId: authUser.id }, select: { startTime: true, paymentMethod: true, paymentStatus: true } }),
        prisma.user.findUnique({ where: { id: authUser.id }, select: { lateCancelCount: true, noShowBypass: true } }),
        prisma.salonSettings.findUnique({ where: { id: "default" }, select: { minCancelHours: true, maxNoShowStrikes: true } }),
    ]);
    if (!reservation || !user) return { success: false, message: "Nie znaleziono rezerwacji." };

    const minCancelHours = settings?.minCancelHours ?? 1;
    const outcome = decideLateCancel({
        late: isLateCancellation(reservation.startTime, new Date(), minCancelHours),
        priorLateCancels: user.lateCancelCount,
        bypass: user.noShowBypass,
    });
    return {
        success: true,
        outcome,
        notice: lateCancelNotice(outcome, minCancelHours, settings?.maxNoShowStrikes ?? 3),
        paidOnline: reservation.paymentMethod === "ONLINE" && reservation.paymentStatus === "PAID",
    };
}

/**
 * Zleca natychmiastowy 100% zwrot płatności dla klienta poszkodowanego przez urlop/nieobecność barbera.
 */
export async function requestRefundForConflictAction(reservationId: string) {
    try {
        const supabase = await createClient();
        const {
            data: { user: authUser },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !authUser) {
            return { success: false, message: "Musisz być zalogowany." };
        }

        const reservation = await prisma.reservation.findFirst({
            where: { id: reservationId, userId: authUser.id },
            select: { id: true, status: true },
        });
        if (!reservation) {
            return { success: false, message: "Nie znaleziono rezerwacji lub brak uprawnień." };
        }
        if (reservation.status !== "CONFIRMED" && reservation.status !== "PENDING_PAYMENT") {
            return { success: false, message: "Tej wizyty nie można już odwołać." };
        }

        const cancelled = await prisma.$transaction(async (tx) => {
            const res = await tx.reservation.updateMany({
                where: { id: reservation.id, status: { in: ["CONFIRMED", "PENDING_PAYMENT"] } },
                data: { status: "CANCELLED", cancellationReason: "Konflikt grafiku (nieobecność barbera) — odwołanie przez klienta" },
            });
            if (res.count === 0) return false;
            await recordAuditLog({
                tx,
                userId: authUser.id,
                action: "APPOINTMENT_CANCELLED_CONFLICT",
                entity: "Reservation",
                entityId: reservation.id,
                oldValues: { status: reservation.status },
                newValues: { status: "CANCELLED" },
                reason: "Odwołanie z powodu nieobecności barbera",
            });
            return true;
        });
        if (!cancelled) return { success: false, message: "Status wizyty zmienił się w międzyczasie — odśwież stronę." };

        await revertSubscriptionUsage(reservation.id).catch(() => undefined);
        const refund = await refundOnlineCancellation({ reservationId: reservation.id, reason: "Konflikt grafiku po stronie salonu", actorUserId: null });
        await notifyEvent("CANCELLED_BY_CLIENT", { reservationId: reservation.id, actorUserId: authUser.id, reason: "nieobecność barbera", refund });

        revalidatePath("/profile");
        revalidatePath("/profile/notifications");
        revalidatePath("/admin/calendar");

        return {
            success: refund.status !== "FAILED",
            message:
                refund.status === "REFUNDED"
                    ? `Wizyta odwołana. Zwrot ${refund.amount.toFixed(2).replace(".", ",")} zł został zlecony (5–10 dni roboczych).`
                    : refund.status === "NONE"
                      ? "Wizyta odwołana. Nie było płatności online do zwrotu."
                      : "Wizyta odwołana, ale zwrot nie powiódł się automatycznie — salon zrealizuje go ręcznie.",
        };
    } catch (err) {
        console.error("Błąd requestRefundForConflictAction:", err);
        return { success: false, message: "Wystąpił błąd podczas zlecania zwrotu." };
    }
}

/**
 * Funkcja rescheduleReservationAction umożliwia użytkownikowi zmianę terminu swojej rezerwacji w bazie danych.
 * @param data - Obiekt zawierający ID rezerwacji, nową datę i nowy czas.
 * @returns Zwraca obiekt zawierający status sukcesu oraz komunikat o wyniku operacji.
 * @throws Błąd, jeśli użytkownik nie jest zalogowany lub wystąpi problem z zmianą terminu rezerwacji.
 */
export async function rescheduleReservationAction(data: {
    reservationId: string;
    newDate: string;
    newTime: string;
}) {
    try {
        const supabase = await createClient();
        const {
            data: { user: authUser },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !authUser) {
            return { success: false, message: "Musisz być zalogowany." };
        }

        const reservation = await prisma.reservation.findFirst({
            where: {
                id: data.reservationId,
                userId: authUser.id,
            },
            include: {
                services: true,
                barber: { select: { id: true, name: true } },
            },
        });

        if (!reservation) {
            return { success: false, message: "Nie znaleziono rezerwacji lub brak uprawnień." };
        }

        if (reservation.status !== "CONFIRMED" || reservation.startTime.getTime() <= Date.now()) {
            return { success: false, message: "Tej wizyty nie można już przełożyć. Skontaktuj się z salonem." };
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(data.newDate) || !/^\d{2}:\d{2}$/.test(data.newTime)) {
            return { success: false, message: "Wybierz poprawny dzień i godzinę." };
        }

        const limited = await checkRateLimits([{ scope: "reschedule-user", value: authUser.id, limit: 10, windowMs: 60 * 60_000 }], "Za dużo zmian terminu");
        if (limited) return { success: false, message: limited };

        const totalDuration = reservation.services.reduce((acc, s) => acc + (s.duration || 30), 0);
        const maxBuffer = reservation.services.reduce((acc, s) => Math.max(acc, s.bufferTime || 0), 0);

        const newStart = parseWarsawTimeToUTC(data.newDate, data.newTime);
        const newEnd = new Date(newStart.getTime() + (totalDuration + maxBuffer) * 60 * 1000);
        if (Number.isNaN(newStart.getTime())) {
            return { success: false, message: "Wybierz poprawny dzień i godzinę." };
        }

        const [settings, leadMinutes] = await Promise.all([
            prisma.salonSettings.findUnique({ where: { id: "default" }, select: { bookingHorizonDays: true } }),
            getClientBookingLeadMinutes(),
        ]);
        if (newStart.getTime() < Date.now() + leadMinutes * 60_000) {
            return { success: false, message: "Wybrany termin jest za blisko — wybierz późniejszą godzinę." };
        }
        const horizonDays = settings?.bookingHorizonDays ?? 30;
        if (newStart.getTime() > Date.now() + horizonDays * 86_400_000) {
            return { success: false, message: `Wybrana data przekracza horyzont rezerwacji (${horizonDays} dni do przodu).` };
        }
        {
            const [schedule, blocked] = await Promise.all([
                getBarberDailySchedule(reservation.barberId, data.newDate),
                getBlockedRangesForTarget({ dateStr: data.newDate, dayOfWeek: isoDayOfWeekFromKey(data.newDate), barberId: reservation.barberId }),
            ]);
            const startMinute = getMinutesFromDate(newStart);
            const conflict = findBookingConflict({ startMinute, endMinute: startMinute + totalDuration, schedule, blocked });
            if (conflict) return { success: false, message: conflict };
        }

        const moved = await withBarberDayLock(reservation.barberId, data.newDate, async (tx) => {
            const still = await tx.reservation.findFirst({
                where: { id: reservation.id, status: "CONFIRMED", startTime: reservation.startTime, barberId: reservation.barberId },
                select: { id: true },
            });
            if (!still) return false;
            const conflicting = await tx.reservation.findFirst({
                where: {
                    barberId: reservation.barberId,
                    ...getActiveReservationBlockCondition(),
                    id: { not: reservation.id },
                    startTime: { lt: newEnd },
                    endTime: { gt: newStart },
                },
                select: { id: true },
            });

            if (conflicting) {
                return false;
            }

            await tx.reservation.update({
                where: { id: reservation.id },
                data: {
                    startTime: newStart,
                    endTime: newEnd,
                },
            });
            await recordAuditLog({
                tx,
                userId: authUser.id,
                action: "APPOINTMENT_RESCHEDULED_BY_CLIENT",
                entity: "Reservation",
                entityId: reservation.id,
                oldValues: { startTime: reservation.startTime.toISOString(), endTime: reservation.endTime.toISOString() },
                newValues: { startTime: newStart.toISOString(), endTime: newEnd.toISOString() },
            });

            return true;
        });

        if (!moved) {
            return { success: false, message: "Ten termin jest już zajęty albo wizyta została zmieniona przez salon. Odśwież stronę." };
        }

        await notifyEvent("RESCHEDULED_BY_CLIENT", { reservationId: reservation.id, actorUserId: authUser.id, previousStartTime: reservation.startTime });
        const { offerFreedReservationSlot, settleWaitlistAfterBooking } = await import("@/lib/waitlist");
        await offerFreedReservationSlot({ barberId: reservation.barberId, startTime: reservation.startTime, endTime: reservation.endTime });
        await settleWaitlistAfterBooking({ barberId: reservation.barberId, start: newStart, end: newEnd, userId: authUser.id }).catch(() => undefined);

        revalidatePath("/profile");
        revalidatePath("/profile/appointments");
        revalidatePath("/reservations");

        return { success: true, message: "Termin wizyty został pomyślnie zaktualizowany." };
    } catch (err: unknown) {
        console.error("Błąd rescheduleReservationAction:", err);
        return { success: false, message: "Wystąpił błąd podczas zmiany terminu." };
    }
}

/**
 * Funkcja updateFavoriteBarber umożliwia użytkownikowi ustawienie lub usunięcie preferowanego barbera w bazie danych.
 * @param barberId - ID barbera do ustawienia jako preferowanego, lub null w celu usunięcia preferencji.
 * @returns Zwraca obiekt zawierający status sukcesu oraz komunikat o wyniku operacji.
 * @throws Błąd, jeśli użytkownik nie jest zalogowany lub wystąpi problem z aktualizacją danych w bazie.
 */
export async function updateFavoriteBarber(barberId: string | null) {
    try {
        const supabase = await createClient();
        const { data: { user: authUser }, error: authError } = await supabase.auth.getUser();

        if (authError || !authUser) {
            return { success: false, message: "Musisz być zalogowany." };
        }

        await prisma.user.update({
            where: { id: authUser.id },
            data: { favoriteBarberId: barberId },
        });

        revalidatePath("/profile");
        revalidatePath("/reservations");

        return { success: true, message: "Zaktualizowano preferowanego barbera." };
    } catch (err: unknown) {
        console.error("Błąd updateFavoriteBarber:", err);
        return { success: false, message: "Wystąpił błąd podczas zapisu." };
    }
}

/**
 * Funkcja updateUserProfile umożliwia użytkownikowi aktualizację danych profilu w bazie danych.
 * @param data - Obiekt zawierający nowe dane profilu użytkownika.
 * @returns Zwraca obiekt zawierający status sukcesu oraz komunikat o wyniku operacji.
 * @throws Błąd, jeśli użytkownik nie jest zalogowany lub wystąpi problem z aktualizacją danych w bazie.
 */
export async function updateUserProfile(data: {
    firstName: string;
    lastName: string;
    phonePrefix?: string;
    phoneBody: string;
}) {
    try {
        const supabase = await createClient();
        const {
            data: { user: authUser },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !authUser) {
            return { success: false, message: "Musisz być zalogowany." };
        }

        const firstName = data.firstName.trim();
        const lastName = data.lastName.trim();
        if (!firstName || !lastName) return { success: false, message: "Imię i nazwisko są wymagane." };
        const fullName = `${firstName} ${lastName}`;
        const phone = validatePhone(data.phonePrefix, data.phoneBody);
        if (!phone.ok) return { success: false, message: phone.error };

        const before = await prisma.user.findUnique({ where: { id: authUser.id }, select: { phonePrefix: true, phoneBody: true } });
        await prisma.user.update({
            where: { id: authUser.id },
            data: {
                firstName,
                lastName,
                fullName,
                phonePrefix: phone.phonePrefix,
                phoneBody: phone.phoneBody,
            },
        });
        if (before?.phoneBody !== phone.phoneBody || before?.phonePrefix !== phone.phonePrefix) {
            await restoreAbuseHistory(authUser.id, phone.phonePrefix, phone.phoneBody);
        }

        revalidatePath("/profile");
        revalidatePath("/profile/settings");

        return { success: true, message: "Dane profilu zostały pomyślnie zaktualizowane." };
    } catch (err: unknown) {
        console.error("Błąd updateUserProfile:", err);
        return { success: false, message: "Wystąpił błąd podczas aktualizacji profilu." };
    }
}

const PASSWORD_MIN = 8;

/**
 * Zmienia hasło po weryfikacji bieżącego hasła ponownym logowaniem.
 * Sama aktywna sesja (np. na niezablokowanym telefonie) nie wystarcza do przejęcia konta.
 */
export async function changeUserPassword(currentPassword: string, newPassword: string) {
    try {
        if (!currentPassword) return { success: false, message: "Podaj obecne hasło." };
        if (!newPassword || newPassword.length < PASSWORD_MIN) {
            return { success: false, message: `Nowe hasło musi mieć co najmniej ${PASSWORD_MIN} znaków.` };
        }
        if (newPassword === currentPassword) return { success: false, message: "Nowe hasło musi różnić się od obecnego." };

        const supabase = await createClient();
        const {
            data: { user: authUser },
        } = await supabase.auth.getUser();
        if (!authUser?.email) return { success: false, message: "Musisz być zalogowany." };

        const limited = await checkRateLimits([{ scope: "password-change", value: authUser.id, limit: 5, windowMs: 15 * 60_000 }], "Za dużo prób zmiany hasła");
        if (limited) return { success: false, message: limited };

        const { error: verifyError } = await supabase.auth.signInWithPassword({ email: authUser.email, password: currentPassword });
        if (verifyError) {
            await recordAuditLog({ userId: authUser.id, action: "PASSWORD_CHANGE_REJECTED", entity: "User", entityId: authUser.id, reason: "Nieprawidłowe obecne hasło" });
            return { success: false, message: "Obecne hasło jest nieprawidłowe." };
        }

        const { error } = await supabase.auth.updateUser({ password: newPassword });
        if (error) {
            return { success: false, message: error.message.includes("different") ? "Nowe hasło musi różnić się od obecnego." : "Nie udało się zmienić hasła." };
        }

        await recordAuditLog({ userId: authUser.id, action: "PASSWORD_CHANGED", entity: "User", entityId: authUser.id });
        return { success: true, message: "Hasło zostało pomyślnie zaktualizowane." };
    } catch (err: unknown) {
        console.error("Błąd changeUserPassword:", err);
        return { success: false, message: "Wystąpił błąd podczas zmiany hasła." };
    }
}

/**
 * Zmienia adres e-mail: Supabase wysyła link potwierdzający, a `User.email` w bazie zmienia się dopiero po kliknięciu linku
 * (synchronizacja w /auth/callback). Literówka w adresie nie odcina więc klienta od powiadomień i odzyskiwania hasła.
 */
export async function updateUserEmail(newEmail: string) {
    try {
        const supabase = await createClient();
        const {
            data: { user: authUser },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !authUser) {
            return { success: false, message: "Musisz być zalogowany." };
        }

        const cleanEmail = newEmail.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return { success: false, message: "Wprowadź prawidłowy adres e-mail." };
        }

        if (cleanEmail === authUser.email?.toLowerCase()) {
            return { success: false, message: "Nowy adres jest taki sam jak dotychczasowy." };
        }

        const taken = await prisma.user.findFirst({ where: { email: cleanEmail, id: { not: authUser.id } }, select: { id: true } });
        if (taken) return { success: false, message: "Ten adres e-mail jest już przypisany do innego konta." };

        const origin = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
        const { error: supaError } = await supabase.auth.updateUser(
            { email: cleanEmail },
            { emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent("/profile/settings?email=potwierdzony")}` }
        );

        if (supaError) {
            return { success: false, message: supaError.message || "Błąd podczas zmiany e-maila." };
        }

        await recordAuditLog({
            userId: authUser.id,
            action: "EMAIL_CHANGE_REQUESTED",
            entity: "User",
            entityId: authUser.id,
            oldValues: { email: authUser.email },
            newValues: { email: cleanEmail },
        });

        return {
            success: true,
            message: "Wysłaliśmy link potwierdzający. Adres zmieni się po kliknięciu linku (sprawdź też dotychczasową skrzynkę).",
        };
    } catch (err: unknown) {
        console.error("Błąd updateUserEmail:", err);
        return { success: false, message: "Wystąpił błąd podczas aktualizacji adresu e-mail." };
    }
}

import { uploadAvatarImage, deleteAvatarImage } from "@/lib/storage/avatar-images";
import { ALLOWED_IMAGE_MIME_TYPES, MAX_IMAGE_SIZE_BYTES } from "@/lib/storage/service-images";
import { deleteSupabaseAuthUser } from "@/lib/auth/auth-user-deletion";

/**
 * Bezpiecznie przesyła plik zdjęcia profilowego użytkownika do dedykowanego magazynu Supabase Storage
 * i aktualizuje adres URL w bazie danych (bez kodowania Base64).
 */
export async function uploadMyAvatarAction(formData: FormData): Promise<{
    success: boolean;
    avatarUrl?: string;
    message?: string;
}> {
    try {
        const supabase = await createClient();
        const {
            data: { user: authUser },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !authUser) {
            return { success: false, message: "Musisz być zalogowany." };
        }

        const file = formData.get("avatarFile");
        if (!file || !(file instanceof File)) {
            return { success: false, message: "Nie przesłano poprawnego pliku ze zdjęciem." };
        }

        if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type)) {
            return {
                success: false,
                message: "Niedozwolony format pliku. Dozwolone formaty: JPG, PNG, WebP, AVIF.",
            };
        }

        if (file.size > MAX_IMAGE_SIZE_BYTES) {
            return {
                success: false,
                message: "Maksymalny dopuszczalny rozmiar pliku wynosi 5 MB.",
            };
        }

        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        const uploadRes = await uploadAvatarImage({
            fileBuffer: buffer,
            originalFileName: file.name,
            contentType: file.type,
            userId: authUser.id,
        });

        if (!uploadRes.success || !uploadRes.url) {
            return {
                success: false,
                message: uploadRes.error || "Nie udało się zapisać zdjęcia. Spróbuj ponownie.",
            };
        }

        const currentUser = await prisma.user.findUnique({
            where: { id: authUser.id },
            select: { avatarUrl: true },
        });

        await prisma.user.update({
            where: { id: authUser.id },
            data: { avatarUrl: uploadRes.url },
        });

        if (currentUser?.avatarUrl && !currentUser.avatarUrl.startsWith("data:image/")) {
            await deleteAvatarImage(currentUser.avatarUrl).catch(() => {});
        }

        revalidatePath("/profile");
        revalidatePath("/profile/settings");
        revalidatePath("/profile/appointments");
        revalidatePath("/admin");
        revalidatePath("/admin/users");
        revalidatePath("/admin/calendar");

        return {
            success: true,
            avatarUrl: uploadRes.url,
            message: "Zdjęcie profilowe zostało zaktualizowane.",
        };
    } catch (err: unknown) {
        console.error("Błąd uploadMyAvatarAction:", err);
        return { success: false, message: "Wystąpił nieoczekiwany błąd podczas przesyłania zdjęcia." };
    }
}

/**
 * Usuwa zdjęcie profilowe zalogowanego użytkownika.
 */
export async function removeMyAvatarAction(): Promise<{ success: boolean; message: string }> {
    try {
        const supabase = await createClient();
        const {
            data: { user: authUser },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !authUser) {
            return { success: false, message: "Musisz być zalogowany." };
        }

        const currentUser = await prisma.user.findUnique({
            where: { id: authUser.id },
            select: { avatarUrl: true },
        });

        await prisma.user.update({
            where: { id: authUser.id },
            data: { avatarUrl: null },
        });

        if (currentUser?.avatarUrl && !currentUser.avatarUrl.startsWith("data:image/")) {
            await deleteAvatarImage(currentUser.avatarUrl).catch(() => {});
        }

        revalidatePath("/profile");
        revalidatePath("/profile/settings");
        revalidatePath("/profile/appointments");
        revalidatePath("/admin");
        revalidatePath("/admin/users");
        revalidatePath("/admin/calendar");

        return { success: true, message: "Awatar został usunięty." };
    } catch (err: unknown) {
        console.error("Błąd removeMyAvatarAction:", err);
        return { success: false, message: "Nie udało się usunąć zdjęcia profilowego." };
    }
}

/** Zdjęcie z bucketu avatarów Supabase albo lokalnego fallbacku — w obu przypadkach w katalogu tego użytkownika. */
function isOwnAvatarUrl(url: string, userId: string): boolean {
    if (url.length > 2048) return false;
    const safeId = userId.replace(/[^a-zA-Z0-9-]/g, "");
    if (url.startsWith(`/uploads/avatars/user-${safeId}/`) && !url.includes("..")) return true;
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!base) return false;
    try {
        const u = new URL(url);
        const storage = new URL(base);
        return u.protocol === "https:" && u.host === storage.host && u.pathname.startsWith("/storage/v1/object/public/") && u.pathname.includes(`/user-${safeId}/`);
    } catch {
        return false;
    }
}

/**
 * Funkcja updateUserAvatar umożliwia użytkownikowi aktualizację zdjęcia profilowego (awataru) w bazie danych.
 * @param avatarUrl - URL nowego zdjęcia profilowego lub null w celu usunięcia awatara.
 * @returns Zwraca obiekt zawierający status sukcesu oraz komunikat o wyniku operacji.
 * @throws Błąd, jeśli użytkownik nie jest zalogowany lub wystąpi problem z aktualizacją awatara.
 */
export async function updateUserAvatar(avatarUrl: string | null) {
    try {
        const supabase = await createClient();
        const {
            data: { user: authUser },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !authUser) {
            return { success: false, message: "Musisz być zalogowany." };
        }

        if (avatarUrl !== null && !isOwnAvatarUrl(avatarUrl, authUser.id)) {
            return { success: false, message: "Nieprawidłowy adres zdjęcia profilowego." };
        }

        await prisma.user.update({
            where: { id: authUser.id },
            data: { avatarUrl },
        });

        revalidatePath("/profile");
        revalidatePath("/profile/settings");
        revalidatePath("/profile/appointments");
        revalidatePath("/profile/billing");
        revalidatePath("/admin");
        revalidatePath("/admin/calendar");
        revalidatePath("/admin/users");
        revalidatePath("/admin/transactions");
        revalidatePath("/admin/communications");

        return { success: true, message: avatarUrl ? "Zdjęcie profilowe zostało zaktualizowane." : "Awatar został usunięty." };
    } catch (err: unknown) {
        console.error("Błąd updateUserAvatar:", err);
        return { success: false, message: "Nie udało się zapisać zdjęcia profilowego." };
    }
}

/**
 * Pobiera paczkę danych osobowych RODO zalogowanego użytkownika (Art. 15 i 20 RODO).
 */
export async function exportMyGdprDataAction() {
    try {
        const supabase = await createClient();
        const {
            data: { user: authUser },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !authUser) {
            return { error: "Musisz być zalogowany, aby pobrać swoje dane." };
        }

        const limited = await checkRateLimits([{ scope: "gdpr-export", value: authUser.id, limit: 5, windowMs: 60 * 60_000 }], "Za dużo pobrań danych");
        if (limited) return { error: limited };

        const dataPackage = await fetchClientGdprDataPackage(authUser.id);
        if (!dataPackage) {
            return { error: "Nie udało się wczytać Twojego konta. Wyloguj się i zaloguj ponownie." };
        }

        const htmlContent = generatePrintableGdprHtml(dataPackage);

        return {
            success: true,
            dataPackage,
            htmlContent,
            fileName: `moje_dane_rodo_${authUser.id.slice(-6)}.json`,
        };
    } catch (err: unknown) {
        console.error("Błąd exportMyGdprDataAction:", err);
        return { error: "Wystąpił błąd podczas generowania paczki danych." };
    }
}

/**
 * Funkcja deleteUserAccountAction wykonuje procedurę ANONIM (Prawo do bycia zapomnianym - Art. 17 RODO).
 * Trwale zamazuje dane osobowe klienta, anuluje przyszłe wizyty, zachowując integralność fiskalną salonu,
 * a następnie unieważnia sesję logowania w Supabase.
 */
export async function deleteUserAccountAction() {
    try {
        const supabase = await createClient();
        const {
            data: { user: authUser },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !authUser) {
            return { success: false, message: "Musisz być zalogowany, aby usunąć konto." };
        }

        const userId = authUser.id;

        const res = await executeAnonymizeUserAccount({
            userId,
            requestedBy: "SELF",
            reason: "Klient skorzystał z prawa do bycia zapomnianym w ustawieniach profilu (Art. 17 RODO)",
        });

        if (!res.success) {
            return { success: false, message: res.error || "Nie udało się usunąć konta. Spróbuj ponownie albo napisz do salonu." };
        }

        await supabase.auth.signOut();
        await deleteSupabaseAuthUser({ userId, actorUserId: userId, requestedBy: "SELF" });

        revalidatePath("/");
        revalidatePath("/login");

        return { success: true, message: "Twoje konto oraz dane osobowe zostały trwale zanonimizowane." };
    } catch (err: unknown) {
        console.error("Błąd deleteUserAccountAction:", err);
        return { success: false, message: "Wystąpił błąd podczas usuwania konta. Spróbuj ponownie." };
    }
}