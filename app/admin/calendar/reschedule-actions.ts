"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { revalidatePath } from "next/cache";
import { parseWarsawTimeToUTC } from "@/lib/calendar";
import { getMinutesFromDate, minutesToTimeString } from "@/lib/time-utils";
import { getBlockedRangesForTarget } from "@/lib/calendar/blocked-slots";
import { getBarberDailySchedule } from "@/lib/staff/schedules";
import { findBookingConflict } from "@/lib/booking/booking-guard";
import { getRangeAvailability } from "@/lib/booking/range-availability";
import { supersedeChangeOffers } from "@/lib/reservations/change-offer-server";
import { getSalonOpeningHours, isoDayOfWeekFromKey, openingForDay } from "@/lib/settings/opening-hours";
import { withBarberDayLock } from "@/lib/db/locks";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { checkClientBarberRestriction } from "@/lib/reservations/restrictions";
import { notifyEvent } from "@/lib/notifications/events";
import { z } from "zod";

export type SlotStatus =
    | "AVAILABLE"
    | "OCCUPIED"
    | "BREAK"
    | "BLOCKED"
    | "OUT_OF_HOURS"
    | "DAY_OFF";

export interface SlotAvailabilityItem {
    time: string;
    minute: number;
    status: SlotStatus;
    canFit: boolean;
    conflictReason?: string;
    isCurrentReservation?: boolean;
    occupiedDetails?: {
        clientName: string;
        serviceName: string;
        startTime: string;
        endTime: string;
    };
    blockDetails?: {
        title: string;
        reason: string;
    };
}

export interface RescheduleAvailabilityResult {
    dateStr: string;
    barberId: string;
    barberName: string;
    isDayOff: boolean;
    dayOffReason?: string;
    isHoliday: boolean;
    holidayName?: string;
    workingHours: {
        startMinute: number;
        endMinute: number;
        startFormatted: string;
        endFormatted: string;
    } | null;
    lunchBreak: {
        startMinute: number;
        endMinute: number;
        formatted: string;
    } | null;
    slots: SlotAvailabilityItem[];
    closedReason?: string | null;
    error?: string;
}

export interface RescheduleWeekDay {
    date: string;
    isWorking: boolean;
    reason: string | null;
    freeSlots: number;
}

const RescheduleInputSchema = z.object({
    reservationId: z.string().min(1, "Wymagane ID rezerwacji"),
    newBarberId: z.string().min(1, "Wymagane ID fryzjera"),
    newDateStr: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Nieprawidłowy format daty (YYYY-MM-DD)"),
    newTimeStr: z.string().regex(/^\d{2}:\d{2}$/, "Nieprawidłowy format godziny (HH:mm)"),
    reason: z.string().nullish(),
});

export type RescheduleAppointmentInput = z.infer<typeof RescheduleInputSchema>;

/**
 * Oblicza pełną siatkę dostępności godzinowej dla danego barbera, daty oraz czasu trwania wizyty.
 * Zwraca status każdego 15-minutowego slotu oraz informację, czy wizyta o zadanym czasie może się w nim zmieścić.
 */
export async function getBarberDayAvailabilityAction(params: {
    barberId: string;
    dateStr: string;
    reservationId?: string;
    durationMinutes?: number;
}): Promise<RescheduleAvailabilityResult> {
    await assertPermission("MANAGE_APPOINTMENTS");

    const { barberId, dateStr, reservationId, durationMinutes = 30 } = params;

    const barber = await prisma.barber.findUnique({ where: { id: barberId }, select: { id: true, name: true, isActive: true } });

    if (!barber || !barber.isActive) {
        return {
            dateStr,
            barberId,
            barberName: barber?.name || "Nieznany",
            isDayOff: false,
            isHoliday: false,
            workingHours: null,
            lunchBreak: null,
            slots: [],
            error: "Wybrany fryzjer nie istnieje lub jest nieaktywny.",
        };
    }

    const dayOfWeek = isoDayOfWeekFromKey(dateStr);
    const [daySchedule, openingHours] = await Promise.all([getBarberDailySchedule(barberId, dateStr), getSalonOpeningHours()]);
    const opening = openingForDay(openingHours, dayOfWeek);
    const isWorkingToday = !daySchedule.isDayOff && daySchedule.workHours !== null;
    const workStartMinute = daySchedule.workHours?.startMinute ?? opening.openMinute;
    const workEndMinute = daySchedule.workHours?.endMinute ?? opening.closeMinute;

    const workingHours = isWorkingToday
        ? {
              startMinute: workStartMinute,
              endMinute: workEndMinute,
              startFormatted: minutesToTimeString(workStartMinute),
              endFormatted: minutesToTimeString(workEndMinute),
          }
        : null;

    const dayBreaks = daySchedule.breaks.filter((br) => br.endMinute > br.startMinute);
    const firstBreak = dayBreaks[0];
    const lunchBreak = firstBreak
        ? {
              startMinute: firstBreak.startMinute,
              endMinute: firstBreak.endMinute,
              formatted: `${minutesToTimeString(firstBreak.startMinute)} - ${minutesToTimeString(firstBreak.endMinute)}`,
          }
        : null;

    const dayUtcStart = parseWarsawTimeToUTC(dateStr, "00:00");
    const dayUtcEnd = parseWarsawTimeToUTC(dateStr, "23:59");
    const fullDayOff = daySchedule.isDayOff && daySchedule.dayOffReason !== "Dzień wolny od pracy" && daySchedule.dayOffReason !== "Salon zamknięty"
        ? { reason: daySchedule.dayOffReason }
        : null;

    const blockedInfo = await getBlockedRangesForTarget({
        dateStr,
        dayOfWeek,
        barberId,
    });

    const barberReservations = await prisma.reservation.findMany({
        where: {
            barberId,
            status: { in: ["CONFIRMED", "PENDING_PAYMENT", "IN_PROGRESS"] },
            startTime: { lte: dayUtcEnd },
            endTime: { gte: dayUtcStart },
        },
        include: {
            user: { select: { fullName: true, phoneBody: true } },
            services: { include: { service: { select: { name: true } } } },
        },
    });

    const timelineStart = Math.min(opening.isOpen ? opening.openMinute : 480, workStartMinute);
    const timelineEnd = Math.max(opening.isOpen ? opening.closeMinute : 1200, workEndMinute);
    const slotsCount = Math.floor((timelineEnd - timelineStart) / 15);
    const slotStatusArray: SlotStatus[] = [];
    const slotMetadata: {
        occupiedDetails?: SlotAvailabilityItem["occupiedDetails"];
        blockDetails?: SlotAvailabilityItem["blockDetails"];
        isCurrent?: boolean;
    }[] = [];

    for (let i = 0; i < slotsCount; i++) {
        const slotMin = timelineStart + i * 15;
        const slotEndMin = slotMin + 15;

        if (blockedInfo.isHoliday) {
            slotStatusArray.push("DAY_OFF");
            slotMetadata.push({
                blockDetails: {
                    title: blockedInfo.holidayName || "Święto salonu",
                    reason: "Salon nieczynny w ten dzień",
                },
            });
            continue;
        }

        if (fullDayOff) {
            slotStatusArray.push("DAY_OFF");
            slotMetadata.push({
                blockDetails: {
                    title: "Urlop fryzjera",
                    reason: fullDayOff.reason || "Zaplanowany urlop pracownika",
                },
            });
            continue;
        }

        const partialOff = daySchedule.partialDayOffRanges.find((r) => slotMin < r.endMinute && slotEndMin > r.startMinute);
        if (partialOff) {
            slotStatusArray.push("BLOCKED");
            slotMetadata.push({ blockDetails: { title: "Nieobecność barbera", reason: partialOff.reason || "Częściowa nieobecność" } });
            continue;
        }

        if (!isWorkingToday || slotMin < workStartMinute || slotEndMin > workEndMinute) {
            slotStatusArray.push("OUT_OF_HOURS");
            slotMetadata.push({});
            continue;
        }

        if (dayBreaks.some((br) => slotMin < br.endMinute && slotEndMin > br.startMinute)) {
            slotStatusArray.push("BREAK");
            slotMetadata.push({});
            continue;
        }

        const matchingBlock = blockedInfo.blockedRanges.find(
            (b) => slotMin < b.endMinute && slotEndMin > b.startMinute
        );
        if (matchingBlock) {
            slotStatusArray.push("BLOCKED");
            slotMetadata.push({
                blockDetails: {
                    title: matchingBlock.title || "Blokada terminu",
                    reason: matchingBlock.reason,
                },
            });
            continue;
        }

        const isCurrentSlot = barberReservations.some((r) => {
            if (r.id !== reservationId) return false;
            const rStart = getMinutesFromDate(r.startTime);
            const rEnd = getMinutesFromDate(r.endTime);
            return slotMin < rEnd && slotEndMin > rStart;
        });

        if (isCurrentSlot) {
            slotStatusArray.push("AVAILABLE");
            slotMetadata.push({ isCurrent: true });
            continue;
        }

        const collidingApt = barberReservations.find((r) => {
            if (r.id === reservationId) return false;
            const rStart = getMinutesFromDate(r.startTime);
            const rEnd = getMinutesFromDate(r.endTime);
            return slotMin < rEnd && slotEndMin > rStart;
        });

        if (collidingApt) {
            slotStatusArray.push("OCCUPIED");
            slotMetadata.push({
                occupiedDetails: {
                    clientName: collidingApt.user.fullName || "Rezerwacja",
                    serviceName: collidingApt.services.map((s) => s.service?.name).filter(Boolean).join(", ") || "Wizyta",
                    startTime: minutesToTimeString(getMinutesFromDate(collidingApt.startTime)),
                    endTime: minutesToTimeString(getMinutesFromDate(collidingApt.endTime)),
                },
            });
            continue;
        }

        slotStatusArray.push("AVAILABLE");
        slotMetadata.push({});
    }

    const requiredSlots = Math.ceil(durationMinutes / 15);
    const slots: SlotAvailabilityItem[] = [];

    for (let i = 0; i < slotsCount; i++) {
        const slotMin = timelineStart + i * 15;
        const timeStr = minutesToTimeString(slotMin);
        const baseStatus = slotStatusArray[i];
        const meta = slotMetadata[i];

        let canFit = true;
        let conflictReason: string | undefined = undefined;

        if (baseStatus !== "AVAILABLE") {
            canFit = false;
            if (baseStatus === "BREAK") conflictReason = "Slot wypada w przerwie obiadowej fryzjera";
            else if (baseStatus === "OCCUPIED") conflictReason = `Slot zajęty przez: ${meta.occupiedDetails?.clientName || "Inna wizyta"}`;
            else if (baseStatus === "BLOCKED") conflictReason = meta.blockDetails?.reason || "Slot zablokowany w salonie";
            else if (baseStatus === "DAY_OFF") conflictReason = meta.blockDetails?.title || "Dzień wolny od pracy";
            else if (baseStatus === "OUT_OF_HOURS") conflictReason = "Poza godzinami pracy fryzjera";
        } else if (i + requiredSlots > slotsCount) {
            canFit = false;
            conflictReason = "Wizyta wykracza poza harmonogram dnia";
        } else {
            for (let j = 0; j < requiredSlots; j++) {
                const futureStatus = slotStatusArray[i + j];
                const futureMeta = slotMetadata[i + j];

                if (futureStatus !== "AVAILABLE") {
                    canFit = false;
                    const futureTime = minutesToTimeString(timelineStart + (i + j) * 15);
                    if (futureStatus === "BREAK") {
                        conflictReason = `Wizyta (${durationMinutes} min) nachodzi na przerwę o ${futureTime}`;
                    } else if (futureStatus === "OCCUPIED") {
                        conflictReason = `Wizyta koliduje z inną rezerwacją (${futureMeta.occupiedDetails?.clientName}) o ${futureTime}`;
                    } else if (futureStatus === "BLOCKED") {
                        conflictReason = `Wizyta koliduje z blokadą (${futureMeta.blockDetails?.title}) o ${futureTime}`;
                    } else {
                        conflictReason = `Brak wolnego czasu na całą usługę od ${futureTime}`;
                    }
                    break;
                }
            }
        }

        slots.push({
            time: timeStr,
            minute: slotMin,
            status: baseStatus,
            canFit,
            conflictReason,
            isCurrentReservation: meta.isCurrent,
            occupiedDetails: meta.occupiedDetails,
            blockDetails: meta.blockDetails,
        });
    }

    return {
        dateStr,
        barberId,
        barberName: barber.name,
        isDayOff: Boolean(fullDayOff),
        dayOffReason: fullDayOff?.reason || undefined,
        isHoliday: blockedInfo.isHoliday,
        holidayName: blockedInfo.holidayName || undefined,
        workingHours,
        lunchBreak,
        slots,
        closedReason: blockedInfo.isHoliday
            ? `Salon nieczynny${blockedInfo.holidayName ? `: ${blockedInfo.holidayName}` : ""}`
            : !isWorkingToday
              ? !opening.isOpen
                  ? "Salon jest w tym dniu nieczynny."
                  : fullDayOff
                    ? `${barber.name}: ${fullDayOff.reason || "urlop"}`
                    : `${barber.name} nie pracuje w tym dniu.`
              : null,
    };
}

/**
 * Pasek tygodnia w oknie przełożenia: dla 7 dni – czy barber pracuje i ile wolnych godzin startu (jedno zapytanie
 * zakresowe, bez przekładanej wizyty w zajętości). Dni wolne widać, zanim się w nie kliknie.
 */
export async function getRescheduleWeekAction(params: { barberId: string; weekStart: string; durationMinutes: number; reservationId?: string }): Promise<RescheduleWeekDay[]> {
    await assertPermission("MANAGE_APPOINTMENTS");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(params.weekStart)) return [];
    const keys = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(`${params.weekStart}T12:00:00Z`);
        d.setUTCDate(d.getUTCDate() + i);
        return d.toISOString().slice(0, 10);
    });
    const range = await getRangeAvailability({
        barberIds: [params.barberId],
        dateKeys: keys,
        durationFor: () => Math.max(15, params.durationMinutes),
        excludeReservationId: params.reservationId,
    });
    const perDay = range.get(params.barberId);
    return keys.map((date) => {
        const day = perDay?.get(date);
        if (!day) return { date, isWorking: false, reason: "Brak danych", freeSlots: 0 };
        const free = day.slots.filter((t) => !day.unavailableSlots.includes(t)).length;
        return { date, isWorking: day.isWorking, reason: day.reason, freeSlots: day.isWorking ? free : 0 };
    });
}

/**
 * Bezpieczna, transakcyjna akcja serwerowa przenosząca wizytę do nowego terminu / fryzjera / fotela.
 * Wykorzystuje PostgreSQL pg_advisory_xact_lock, re-waliduje wszystkie warunki kolizyjne,
 * zapisuje zdarzenie do AuditLog i powiadamia klienta.
 */
export async function rescheduleAppointmentAction(rawInput: RescheduleAppointmentInput) {
    const adminUser = await assertPermission("MANAGE_APPOINTMENTS");

    const parsed = RescheduleInputSchema.safeParse(rawInput);
    if (!parsed.success) {
        return { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane wejściowe." };
    }

    const { reservationId, newBarberId, newDateStr, newTimeStr, reason } = parsed.data;

    try {
        let previousStartTime: Date | null = null;
        let freed: { barberId: string; startTime: Date; endTime: Date; userId: string } | null = null;
        const result = await withBarberDayLock(newBarberId, newDateStr, async (tx) => {
            const reservation = await tx.reservation.findUnique({
                where: { id: reservationId },
                include: {
                    user: true,
                    services: { include: { service: true } },
                    barber: true,
                },
            });

            if (!reservation) {
                return { error: "Nie znaleziono wybranej rezerwacji." };
            }

            if (reservation.status === "CANCELLED" || reservation.status === "NO_SHOW") {
                return { error: `Nie można przenieść wizyty o statusie: ${reservation.status}.` };
            }

            const durationMs = reservation.endTime.getTime() - reservation.startTime.getTime();
            const newStartTime = parseWarsawTimeToUTC(newDateStr, newTimeStr);
            const newEndTime = new Date(newStartTime.getTime() + durationMs);

            const restriction = await checkClientBarberRestriction(reservation.userId, newBarberId);
            if (restriction.isRestricted) {
                return {
                    error: restriction.reason || "Wybrany fryzjer nie może realizować usług dla tego klienta (aktywna reguła wykluczenia).",
                };
            }

            const newBarber = await tx.barber.findUnique({
                where: { id: newBarberId },
                include: { schedules: true },
            });

            if (!newBarber || !newBarber.isActive) {
                return { error: "Wybrany fryzjer nie istnieje lub jest nieaktywny." };
            }

            const dayOfWeek = isoDayOfWeekFromKey(newDateStr);
            const [daySchedule, blockedInfo] = await Promise.all([
                getBarberDailySchedule(newBarberId, newDateStr),
                getBlockedRangesForTarget({ dateStr: newDateStr, dayOfWeek, barberId: newBarberId }),
            ]);
            const startMinInWarsaw = getMinutesFromDate(newStartTime);
            const serviceMinutes = reservation.services.reduce((a, s) => a + (s.duration || 0), 0) || Math.round(durationMs / 60_000);
            const conflict = findBookingConflict({
                startMinute: startMinInWarsaw,
                endMinute: startMinInWarsaw + serviceMinutes,
                schedule: daySchedule,
                blocked: blockedInfo,
            });
            if (conflict) {
                return { error: `${newBarber.name}: ${conflict}` };
            }

            const collidingReservation = await tx.reservation.findFirst({
                where: {
                    id: { not: reservationId },
                    barberId: newBarberId,
                    status: { in: ["CONFIRMED", "PENDING_PAYMENT", "IN_PROGRESS"] },
                    startTime: { lt: newEndTime },
                    endTime: { gt: newStartTime },
                },
                include: {
                    user: { select: { fullName: true } },
                },
            });

            if (collidingReservation) {
                return {
                    error: `Kolizja terminów! Fryzjer ${newBarber.name} ma już w tym czasie inną wizytę (Klient: ${collidingReservation.user.fullName || "Rezerwacja"}).`,
                };
            }

            const updated = await tx.reservation.update({
                where: { id: reservationId },
                data: {
                    barberId: newBarberId,
                    startTime: newStartTime,
                    endTime: newEndTime,
                    chairId: null,
                },
                include: {
                    barber: { select: { name: true } },
                },
            });

            previousStartTime = reservation.startTime;
            freed = { barberId: reservation.barberId, startTime: reservation.startTime, endTime: reservation.endTime, userId: reservation.userId };
            await supersedeChangeOffers(reservationId, tx);
            await recordAuditLog({
                tx,
                userId: adminUser.id,
                action: "APPOINTMENT_RESCHEDULED",
                entity: "Reservation",
                entityId: reservationId,
                oldValues: {
                    barberId: reservation.barberId,
                    barberName: reservation.barber.name,
                    startTime: reservation.startTime.toISOString(),
                    endTime: reservation.endTime.toISOString(),
                },
                newValues: {
                    barberId: newBarberId,
                    barberName: newBarber.name,
                    startTime: newStartTime.toISOString(),
                    endTime: newEndTime.toISOString(),
                },
                reason: reason || "Zmiana terminu przez recepcję/administratora",
            });

            revalidatePath("/admin/calendar");
            revalidatePath("/profile/appointments");

            return {
                success: true,
                data: {
                    id: updated.id,
                    newStartTime: updated.startTime.toISOString(),
                    newEndTime: updated.endTime.toISOString(),
                    barberName: updated.barber.name,
                },
            };
        });
        if ("success" in result && result.success) {
            await notifyEvent("RESCHEDULED_BY_SALON", { reservationId, actorUserId: adminUser.id, reason: reason ?? null, previousStartTime });
            const moved = freed as { barberId: string; startTime: Date; endTime: Date; userId: string } | null;
            if (moved) {
                const { offerFreedReservationSlot, settleWaitlistAfterBooking } = await import("@/lib/waitlist");
                await offerFreedReservationSlot(moved);
                await settleWaitlistAfterBooking({
                    barberId: newBarberId,
                    start: new Date(result.data.newStartTime),
                    end: new Date(result.data.newEndTime),
                    userId: moved.userId,
                }).catch(() => undefined);
            }
        }
        return result;
    } catch (err) {
        console.error("Błąd podczas transakcyjnego przenoszenia wizyty:", err);
        return {
            error: err instanceof Error ? err.message : "Wystąpił błąd podczas zmiany terminu wizyty.",
        };
    }
}
