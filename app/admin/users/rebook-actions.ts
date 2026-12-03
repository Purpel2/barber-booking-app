"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { computeRetention, suggestedRebookDate } from "@/lib/clients/retention";
import { addDaysToDayKey } from "@/lib/admin/warsaw-range";
import { toWarsawDayKey } from "@/lib/db/locks";
import { createManualAppointment } from "@/app/admin/calendar/actions";
import { parseWarsawTimeToUTC } from "@/lib/calendar";
import { dayKeysFrom, freeSlots, getRangeAvailability } from "@/lib/booking/range-availability";
import { barberPerformsAll, blockMinutesFor } from "@/lib/booking/service-durations";
import { pickRebookSlots, REBOOK_ANY_BARBER, type RebookSlot } from "@/lib/clients/rebook-slots";

export interface RebookDay {
    date: string;
    slots: RebookSlot[];
}

export interface RebookOptions {
    userId: string;
    clientName: string;
    barberId: string;
    barberName: string;
    lastBarberId: string;
    barbers: { id: string; name: string }[];
    serviceIds: string[];
    serviceNames: string[];
    durationMinutes: number;
    lastVisitAt: string | null;
    usualGapDays: number | null;
    suggestedDate: string;
    fromDate: string;
    toDate: string;
    nextFromDate: string;
    earliestDate: string;
    days: RebookDay[];
}

const WINDOW_DAYS = 14;

/** Propozycje terminów „Umów ponownie” dla klienta: ostatnie usługi, preferowany barber i wolne godziny w kolejnych dniach. */
export async function getClientRebookOptionsAction(params: {
    userId: string;
    barberId?: string;
    fromDate?: string;
}): Promise<{ error: string } | { options: RebookOptions }> {
    await assertPermission("MANAGE_APPOINTMENTS");
    const now = new Date();

    const user = await prisma.user.findUnique({
        where: { id: params.userId },
        select: {
            id: true,
            fullName: true,
            isBlocked: true,
            isArchived: true,
            reservations: {
                where: { status: { in: ["COMPLETED", "CONFIRMED"] } },
                orderBy: { startTime: "desc" },
                take: 40,
                select: {
                    startTime: true,
                    status: true,
                    barberId: true,
                    services: { select: { serviceId: true, service: { select: { name: true, isActive: true } } } },
                },
            },
        },
    });
    if (!user) return { error: "Nie znaleziono klienta." };
    if (user.isArchived) return { error: "Konto jest zarchiwizowane." };
    if (user.isBlocked) return { error: "Konto jest zablokowane — odblokuj je przed umówieniem wizyty." };

    const completed = user.reservations.filter((r) => r.status === "COMPLETED" && r.startTime <= now);
    const upcoming = user.reservations.filter((r) => r.status === "CONFIRMED" && r.startTime > now);
    const last = completed[0];
    if (!last) return { error: "Klient nie ma zakończonych wizyt — umów pierwszą wizytę z kalendarza." };

    const retention = computeRetention(completed.map((r) => r.startTime), upcoming.map((r) => r.startTime), now);
    const activeLines = last.services.filter((s) => s.service.isActive);
    if (activeLines.length === 0) return { error: "Usługi z ostatniej wizyty są nieaktywne — umów wizytę z kalendarza." };
    const serviceIds = activeLines.map((s) => s.serviceId);

    const [allBarbers, services] = await Promise.all([
        prisma.barber.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
        prisma.service.findMany({
            where: { id: { in: serviceIds } },
            select: {
                id: true,
                duration: true,
                bufferTime: true,
                barbers: { select: { id: true } },
                barberOverrides: { select: { barberId: true, customDuration: true, customBuffer: true } },
            },
        }),
    ]);
    const barbers = allBarbers.filter((b) => barberPerformsAll(services, b.id));
    if (barbers.length === 0) return { error: "Żaden aktywny barber nie wykonuje tych usług." };

    const isAny = params.barberId === REBOOK_ANY_BARBER;
    const lastBarberId = barbers.some((b) => b.id === last.barberId) ? last.barberId : barbers[0].id;
    const selectedId = isAny ? REBOOK_ANY_BARBER : barbers.some((b) => b.id === params.barberId) ? params.barberId! : lastBarberId;
    const searchIds = isAny ? [lastBarberId, ...barbers.map((b) => b.id).filter((id) => id !== lastBarberId)] : [selectedId];

    const tomorrowKey = addDaysToDayKey(toWarsawDayKey(now), 1);
    const suggestedRaw = toWarsawDayKey(suggestedRebookDate(new Date(retention.lastVisitAt!), retention.rebookAfterDays, now));
    const suggested = suggestedRaw < tomorrowKey ? tomorrowKey : suggestedRaw;
    const fromDate = params.fromDate && params.fromDate >= tomorrowKey ? params.fromDate : suggested;
    const keys = dayKeysFrom(fromDate, WINDOW_DAYS);

    const availability = await getRangeAvailability({
        barberIds: searchIds,
        dateKeys: keys,
        durationFor: (id) => blockMinutesFor(services, id),
        now,
    });
    const names = new Map(barbers.map((b) => [b.id, b.name]));
    const days: RebookDay[] = keys
        .map((date) => ({
            date,
            slots: pickRebookSlots(
                searchIds.map((id) => ({ barberId: id, barberName: names.get(id) ?? "", free: freeSlots(availability.get(id)?.get(date)) }))
            ),
        }))
        .filter((d) => d.slots.length > 0);

    return {
        options: {
            userId: user.id,
            clientName: user.fullName || "Klient",
            barberId: selectedId,
            barberName: isAny ? "Dowolny barber" : names.get(selectedId) ?? "",
            lastBarberId,
            barbers,
            serviceIds,
            serviceNames: activeLines.map((s) => s.service.name),
            durationMinutes: blockMinutesFor(services, isAny ? lastBarberId : selectedId),
            lastVisitAt: retention.lastVisitAt,
            usualGapDays: retention.usualGapDays,
            suggestedDate: suggested,
            fromDate,
            toDate: keys[keys.length - 1],
            nextFromDate: addDaysToDayKey(keys[keys.length - 1], 1),
            earliestDate: tomorrowKey,
            days,
        },
    };
}

/** Rezerwacja wybranego terminu (pełna walidacja kolizji/grafiku w createManualAppointment). */
export async function bookClientRebookAction(input: {
    userId: string;
    barberId: string;
    serviceIds: string[];
    date: string;
    time: string;
}): Promise<{ error?: string; success?: boolean; reservationId?: string; startIso?: string }> {
    await assertPermission("MANAGE_APPOINTMENTS");
    if (input.barberId === REBOOK_ANY_BARBER) return { error: "Wybierz konkretną godzinę — barber jest przypisany do terminu." };
    const res = await createManualAppointment({
        date: input.date,
        time: input.time,
        barberId: input.barberId,
        serviceIds: input.serviceIds,
        customerType: "existing",
        existingUserId: input.userId,
        paymentMethod: "ON_SITE",
        isPaid: false,
        source: "PHONE",
        internalNotes: "Umówiono ponownie z karty klienta.",
    });
    if ("error" in res && res.error) return { error: res.error };
    return {
        success: true,
        reservationId: "reservationId" in res ? (res.reservationId as string | undefined) : undefined,
        startIso: parseWarsawTimeToUTC(input.date, input.time).toISOString(),
    };
}
