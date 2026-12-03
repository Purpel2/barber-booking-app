"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { toWarsawDayKey } from "@/lib/db/locks";
import { getMinutesFromDate, minutesToTimeString } from "@/lib/time-utils";
import { getBarberDayAvailabilityAction } from "./reschedule-actions";
import { createManualAppointment } from "./actions";
import { getActiveServicePromotions } from "@/lib/promotions";
import { quoteBooking } from "@/lib/pricing/booking-quote";
import { loadBarberTailWindow } from "@/lib/calendar/walkin-overtime";
import { extendedShiftEnd, tailAsWindow, walkInFit } from "@/lib/admin/fast-walkin";

export interface WalkInServiceOption {
    id: string;
    name: string;
    price: number;
    duration: number;
}

export interface WalkInCandidate {
    barberId: string;
    barberName: string;
    imageUrl: string | null;
    startTime: string;
    waitMinutes: number;
    durationMinutes: number;
    totalPrice: number;
    overtimeMinutes: number;
    shiftEnd: string | null;
    extendedShiftEnd: string | null;
}

export interface WalkInAvailability {
    date: string;
    nowTime: string;
    candidates: WalkInCandidate[];
    unavailable: { barberId: string; barberName: string; reason: string }[];
}

const SLOT_MINUTES = 15;
const GRACE_MINUTES = 5;

/** Aktywne usługi do szybkiego wyboru przy walk-inie (najkrótsze/popularne na górze). */
export async function getWalkInServicesAction(): Promise<WalkInServiceOption[]> {
    await assertPermission("MANAGE_APPOINTMENTS");

    const services = await prisma.service.findMany({
        where: { isActive: true },
        select: { id: true, name: true, price: true, duration: true },
        orderBy: [{ category: "asc" }, { duration: "asc" }, { name: "asc" }],
    });

    return services.map((s) => ({ id: s.id, name: s.name, price: Number(s.price), duration: s.duration }));
}

/**
 * "Next available barber": dla każdego aktywnego barbera wykonującego wybrane usługi wyznacza
 * najwcześniejszy dzisiejszy slot (od teraz), w którym zmieści się cała wizyta — tym samym silnikiem
 * dostępności co kalendarz (grafik, przerwy, urlopy, blokady, kolizje). Wynik posortowany po czasie oczekiwania.
 */
export async function findNextAvailableBarbersAction(serviceIds: string[]): Promise<{ data?: WalkInAvailability; error?: string }> {
    await assertPermission("MANAGE_APPOINTMENTS");

    const uniqueServiceIds = Array.from(new Set(serviceIds));
    if (uniqueServiceIds.length === 0) {
        return { error: "Wybierz co najmniej jedną usługę." };
    }

    const now = new Date();
    const date = toWarsawDayKey(now);
    const nowMinute = getMinutesFromDate(now);
    const earliestStart = Math.ceil(Math.max(0, nowMinute - GRACE_MINUTES) / SLOT_MINUTES) * SLOT_MINUTES;

    const [barbers, services, promotions] = await Promise.all([
        prisma.barber.findMany({
            where: { isActive: true },
            select: { id: true, name: true, imageUrl: true },
            orderBy: { name: "asc" },
        }),
        prisma.service.findMany({
            where: { id: { in: uniqueServiceIds }, isActive: true },
            include: {
                barbers: { select: { id: true } },
                barberOverrides: true,
            },
        }),
        getActiveServicePromotions(),
    ]);

    if (services.length !== uniqueServiceIds.length) {
        return { error: "Część wybranych usług jest nieaktywna. Odśwież listę." };
    }

    const candidates: WalkInCandidate[] = [];
    const unavailable: WalkInAvailability["unavailable"] = [];

    await Promise.all(
        barbers.map(async (barber) => {
            const canPerformAll = services.every(
                (s) => s.barbers.length === 0 || s.barbers.some((b) => b.id === barber.id)
            );
            if (!canPerformAll) {
                unavailable.push({ barberId: barber.id, barberName: barber.name, reason: "Nie wykonuje wybranych usług" });
                return;
            }

            const quote = quoteBooking({
                services: services.map((s) => ({
                    ...s,
                    override: s.barberOverrides.find((x) => x.barberId === barber.id) ?? null,
                })),
                promotions,
                startTime: now,
            });
            const durationMinutes = quote.blockMinutes;
            const totalPrice = quote.totalPrice;

            const availability = await getBarberDayAvailabilityAction({
                barberId: barber.id,
                dateStr: date,
                durationMinutes,
            });

            const slot = availability.slots.find((sl) => sl.canFit && sl.minute >= earliestStart);
            if (!slot && !availability.isDayOff && !availability.isHoliday) {
                const tail = await loadBarberTailWindow(barber.id, date, nowMinute);
                const fit = tail ? walkInFit({ startMinute: tail.startMinute, blockMinutes: durationMinutes, window: tailAsWindow(tail, nowMinute), limits: tail.limits }) : null;
                if (tail && fit?.status === "OVERTIME") {
                    candidates.push({
                        barberId: barber.id,
                        barberName: barber.name,
                        imageUrl: barber.imageUrl || null,
                        startTime: minutesToTimeString(tail.startMinute),
                        waitMinutes: Math.max(0, tail.startMinute - nowMinute),
                        durationMinutes,
                        totalPrice: Math.round(totalPrice * 100) / 100,
                        overtimeMinutes: fit.overtimeMinutes,
                        shiftEnd: minutesToTimeString(tail.limits.workEndMinute),
                        extendedShiftEnd: minutesToTimeString(extendedShiftEnd(fit.endMinute, tail.limits.hardEndMinute)),
                    });
                    return;
                }
                if (fit?.status === "BLOCKED") {
                    unavailable.push({ barberId: barber.id, barberName: barber.name, reason: `Nadgodziny niemożliwe: ${fit.reason.toLowerCase()}` });
                    return;
                }
            }
            if (!slot) {
                unavailable.push({
                    barberId: barber.id,
                    barberName: barber.name,
                    reason: availability.isDayOff
                        ? "Urlop / dzień wolny"
                        : availability.isHoliday
                        ? "Salon nieczynny"
                        : "Brak wolnego okna do końca dnia",
                });
                return;
            }

            candidates.push({
                barberId: barber.id,
                barberName: barber.name,
                imageUrl: barber.imageUrl || null,
                startTime: slot.time,
                waitMinutes: Math.max(0, slot.minute - nowMinute),
                durationMinutes,
                totalPrice: Math.round(totalPrice * 100) / 100,
                overtimeMinutes: 0,
                shiftEnd: null,
                extendedShiftEnd: null,
            });
        })
    );

    candidates.sort(
        (a, b) => Number(a.overtimeMinutes > 0) - Number(b.overtimeMinutes > 0) || a.waitMinutes - b.waitMinutes || a.barberName.localeCompare(b.barberName, "pl")
    );
    unavailable.sort((a, b) => a.barberName.localeCompare(b.barberName, "pl"));

    return { data: { date, nowTime: minutesToTimeString(nowMinute), candidates, unavailable } };
}

/**
 * Zapisuje walk-in na wskazany slot. Zapis przechodzi przez createManualAppointment
 * (kanoniczna blokada barber-day + pełna walidacja kolizji), więc dwa równoległe walk-iny
 * nie trafią na ten sam slot — przegrany dostaje błąd i odświeża listę.
 */
export async function createWalkInAction(input: {
    barberId: string;
    time: string;
    serviceIds: string[];
    name?: string;
    phone?: string;
    extendShiftToFit?: boolean;
}): Promise<{ success?: boolean; reservationId?: string; error?: string }> {
    await assertPermission("MANAGE_APPOINTMENTS");

    if (!/^\d{2}:\d{2}$/.test(input.time)) {
        return { error: "Nieprawidłowa godzina." };
    }

    const res = await createManualAppointment({
        date: toWarsawDayKey(new Date()),
        time: input.time,
        barberId: input.barberId,
        serviceIds: Array.from(new Set(input.serviceIds)),
        customerType: "guest",
        guestCustomer: {
            name: input.name?.trim() || undefined,
            phone: input.phone?.trim() || undefined,
        },
        paymentMethod: "ON_SITE",
        isPaid: false,
        source: "WALK_IN",
        internalNotes: input.extendShiftToFit ? "Walk-in (szybkie przypisanie, po końcu zmiany)" : "Walk-in (szybkie przypisanie)",
        extendShiftToFit: input.extendShiftToFit === true,
    });

    if ("success" in res && res.success) {
        return { success: true, reservationId: res.reservationId };
    }
    return { error: ("error" in res && res.error) || "Nie udało się zapisać walk-ina." };
}
