"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { toWarsawDayKey } from "@/lib/db/locks";
import { getMinutesFromDate, minutesToTimeString } from "@/lib/time-utils";
import { getActiveServicePromotions } from "@/lib/promotions";
import { quoteBooking } from "@/lib/pricing/booking-quote";
import {
    findFreeWindows,
    pickHardEnd,
    tailAsWindow,
    walkInFit,
    walkInStartMinute,
    WALKIN_SLOT,
    type FreeWindow,
    type OvertimeLimits,
} from "@/lib/admin/fast-walkin";
import { getBarberDailySchedule } from "@/lib/staff/schedules";
import { getBlockedRangesForTarget } from "@/lib/calendar/blocked-slots";
import { getSalonOpeningHours, isoDayOfWeekFromKey, openingForDay } from "@/lib/settings/opening-hours";
import { parseWarsawTimeToUTC } from "@/lib/calendar";
import { loadBarberTailWindow } from "@/lib/calendar/walkin-overtime";
import { getBarberDayAvailabilityAction } from "./reschedule-actions";
import { createWalkInAction } from "./walk-in-actions";
import { updateAppointmentStatus } from "./actions";

export interface FastWalkInService {
    id: string;
    name: string;
    blockMinutes: number;
    price: number;
    fit: "FITS" | "OVERTIME" | "BLOCKED";
    overtimeMinutes: number;
    blockedReason: string | null;
}

export interface FastWalkInBarber {
    barberId: string;
    name: string;
    imageUrl: string | null;
    window: FreeWindow | null;
    /** Wszystkie dzisiejsze wolne okna (od teraz), co najmniej 15 min. */
    windows: FreeWindow[];
    freeUntil: string | null;
    reason: string | null;
    services: FastWalkInService[];
    shiftEnd: string | null;
    startMinute: number;
    limits: OvertimeLimits | null;
    overtimeOnly: boolean;
}

export interface FastWalkInBoard {
    nowTime: string;
    nowMinute: number;
    todayKey: string;
    barbers: FastWalkInBarber[];
}

/**
 * Granice nadgodzin: tylko gdy okno kończy się razem ze zmianą. Twarda granica = kolejna wizyta,
 * blokada / nieobecność częściowa albo zamknięcie salonu (najwcześniejsze).
 */
async function loadOvertimeLimits(barberId: string, date: string, window: FreeWindow): Promise<OvertimeLimits | null> {
    const schedule = await getBarberDailySchedule(barberId, date);
    if (!schedule.workHours) return null;
    const workEnd = schedule.workHours.endMinute;
    if (window.startMinute + window.gapMinutes < workEnd) return null;

    const dayOfWeek = isoDayOfWeekFromKey(date);
    const [opening, blocked, nextVisit] = await Promise.all([
        getSalonOpeningHours().then((h) => openingForDay(h, dayOfWeek)),
        getBlockedRangesForTarget({ dateStr: date, dayOfWeek, barberId }),
        prisma.reservation.findFirst({
            where: {
                barberId,
                status: { in: ["CONFIRMED", "PENDING_PAYMENT", "IN_PROGRESS"] },
                startTime: { gte: parseWarsawTimeToUTC(date, minutesToTimeString(workEnd)) },
            },
            orderBy: { startTime: "asc" },
            select: { startTime: true },
        }),
    ]);
    const after = [...blocked.blockedRanges, ...schedule.partialDayOffRanges]
        .filter((r) => r.endMinute > workEnd)
        .map((r) => Math.max(workEnd, r.startMinute));
    const nextVisitMinute = nextVisit && toWarsawDayKey(nextVisit.startTime) === date ? getMinutesFromDate(nextVisit.startTime) : null;
    return pickHardEnd({
        workEndMinute: workEnd,
        closingMinute: opening.isOpen ? opening.closeMinute : workEnd,
        nextVisitMinute,
        nextBlockMinute: after.length ? Math.min(...after) : null,
    });
}

/**
 * Okna walk-inu barbera: wolne sloty od teraz; gdy ich brak (zostało < 15 min zmiany albo zmiana minęła) –
 * ogon dnia, w którym cała wizyta może być w nadgodzinach.
 * @param preferStart - Początek okna wybranego na tablicy; bez niego (albo gdy okno zniknęło) pierwsze okno.
 */
async function resolveWalkInWindow(
    barberId: string,
    date: string,
    nowMinute: number,
    preferStart?: number
): Promise<{
    window: FreeWindow | null;
    windows: FreeWindow[];
    preferredMissing: boolean;
    limits: OvertimeLimits | null;
    overtimeOnly: boolean;
    isHoliday: boolean;
    isDayOff: boolean;
}> {
    const availability = await getBarberDayAvailabilityAction({ barberId, dateStr: date, durationMinutes: WALKIN_SLOT });
    const flags = { isHoliday: Boolean(availability.isHoliday), isDayOff: Boolean(availability.isDayOff) };
    const windows = availability.error ? [] : findFreeWindows(availability.slots, nowMinute).filter((w) => w.gapMinutes >= WALKIN_SLOT || w.isNow);
    const preferred = preferStart === undefined ? undefined : windows.find((w) => w.startMinute === preferStart);
    const window = preferred ?? windows[0] ?? null;
    const preferredMissing = preferStart !== undefined && !preferred;
    if (window) return { window, windows, preferredMissing, limits: await loadOvertimeLimits(barberId, date, window), overtimeOnly: false, ...flags };
    if (flags.isHoliday || flags.isDayOff) return { window: null, windows: [], preferredMissing, limits: null, overtimeOnly: false, ...flags };
    const tail = await loadBarberTailWindow(barberId, date, nowMinute);
    if (!tail) return { window: null, windows: [], preferredMissing, limits: null, overtimeOnly: false, ...flags };
    const tailWindow = tailAsWindow(tail, nowMinute);
    return { window: tailWindow, windows: [tailWindow], preferredMissing: false, limits: tail.limits, overtimeOnly: true, ...flags };
}

type WalkInServiceRow = Awaited<ReturnType<typeof loadWalkInServices>>[number];

async function loadWalkInServices(barberId?: string) {
    return prisma.service.findMany({
        where: { isActive: true, isAddon: false, ...(barberId ? { OR: [{ barbers: { none: {} } }, { barbers: { some: { id: barberId } } }] } : {}) },
        include: { barbers: { select: { id: true } }, barberOverrides: true },
        orderBy: [{ category: "asc" }, { duration: "asc" }],
    });
}

/**
 * Kafel barbera dla wybranego okna: usługi z dopasowaniem (mieści się / nadgodziny / nie zmieści się) i lista wszystkich okien dnia.
 * @param b - Barber.
 * @param ctx - Dzień, bieżąca minuta, usługi, promocje i opcjonalny początek wybranego okna.
 */
async function buildWalkInRow(
    b: { id: string; name: string; imageUrl: string | null },
    ctx: { date: string; now: Date; nowMinute: number; services: WalkInServiceRow[]; promotions: Awaited<ReturnType<typeof getActiveServicePromotions>>; preferStart?: number }
): Promise<FastWalkInBarber> {
    const resolved = await resolveWalkInWindow(b.id, ctx.date, ctx.nowMinute, ctx.preferStart);
    const window = resolved.window;
    const reason = resolved.isHoliday ? "Salon nieczynny" : resolved.isDayOff ? "Dzień wolny" : window ? null : "Brak wolnego miejsca dziś";
    const limits = resolved.limits;
    const startMinute = window ? walkInStartMinute(window, ctx.nowMinute) : 0;
    const startTime = window && !window.isNow ? parseWarsawTimeToUTC(ctx.date, minutesToTimeString(startMinute)) : ctx.now;
    const fitting: FastWalkInService[] = window
        ? ctx.services
              .filter((s) => s.barbers.length === 0 || s.barbers.some((x) => x.id === b.id))
              .map((s) => {
                  const quote = quoteBooking({
                      services: [{ ...s, override: s.barberOverrides.find((o) => o.barberId === b.id) ?? null }],
                      promotions: ctx.promotions,
                      startTime,
                  });
                  const fit = walkInFit({ startMinute, blockMinutes: quote.blockMinutes, window, limits });
                  return {
                      id: s.id,
                      name: s.name,
                      blockMinutes: quote.blockMinutes,
                      price: Math.round(quote.totalPrice * 100) / 100,
                      fit: fit.status,
                      overtimeMinutes: fit.status === "OVERTIME" ? fit.overtimeMinutes : 0,
                      blockedReason: fit.status === "BLOCKED" ? fit.reason : null,
                  };
              })
        : [];
    return {
        barberId: b.id,
        name: b.name,
        imageUrl: b.imageUrl || null,
        window,
        windows: resolved.windows,
        freeUntil: window ? minutesToTimeString(window.startMinute + window.gapMinutes) : null,
        reason,
        services: fitting,
        shiftEnd: limits ? minutesToTimeString(limits.workEndMinute) : null,
        startMinute,
        limits,
        overtimeOnly: resolved.overtimeOnly,
    };
}

/** Dane kafli „Wolni teraz”: aktywni barberzy z wolnymi oknami dnia i usługami, które mieszczą się w pierwszym oknie. */
export async function getFastWalkInBoardAction(): Promise<FastWalkInBoard> {
    await assertPermission("MANAGE_APPOINTMENTS");
    const now = new Date();
    const date = toWarsawDayKey(now);
    const nowMinute = getMinutesFromDate(now);

    const [barbers, services, promotions] = await Promise.all([
        prisma.barber.findMany({ where: { isActive: true }, select: { id: true, name: true, imageUrl: true }, orderBy: { name: "asc" } }),
        loadWalkInServices(),
        getActiveServicePromotions(),
    ]);

    const rows = await Promise.all(barbers.map((b) => buildWalkInRow(b, { date, now, nowMinute, services, promotions })));
    return { nowTime: minutesToTimeString(nowMinute), nowMinute, todayKey: date, barbers: rows };
}

/**
 * Kafel barbera dla okna wybranego na tablicy „Wolni teraz” (usługi przeliczone dla tego okna).
 * @param barberId - Barber.
 * @param startMinute - Początek wybranego okna.
 */
export async function getFastWalkInWindowAction(barberId: string, startMinute: number): Promise<FastWalkInBarber | { error: string }> {
    await assertPermission("MANAGE_APPOINTMENTS");
    const now = new Date();
    const date = toWarsawDayKey(now);
    const nowMinute = getMinutesFromDate(now);
    const [barber, services, promotions] = await Promise.all([
        prisma.barber.findFirst({ where: { id: barberId, isActive: true }, select: { id: true, name: true, imageUrl: true } }),
        loadWalkInServices(barberId),
        getActiveServicePromotions(),
    ]);
    if (!barber) return { error: "Nie znaleziono barbera." };
    const row = await buildWalkInRow(barber, { date, now, nowMinute, services, promotions, preferStart: startMinute });
    if (row.window?.startMinute !== startMinute) return { error: "To okno jest już zajęte. Odśwież tablicę." };
    return row;
}

/**
 * Zapisuje wizytę walk-in u wolnego barbera: w oknie „teraz” od razu ją rozpoczyna, w późniejszym oknie
 * (`windowStartMinute`) zapisuje na jego początek. Gdy wizyta wychodzi poza grafik, wymaga potwierdzenia nadgodzin (`confirmOvertime`).
 */
export async function startFastWalkInAction(input: {
    barberId: string;
    serviceIds: string[];
    name?: string;
    phone?: string;
    confirmOvertime?: boolean;
    windowStartMinute?: number;
}): Promise<{ success?: boolean; started?: boolean; time?: string; error?: string; code?: "OVERTIME"; overtimeMinutes?: number }> {
    await assertPermission("MANAGE_APPOINTMENTS");
    if (input.serviceIds.length === 0) return { error: "Wybierz usługę." };

    const now = new Date();
    const nowMinute = getMinutesFromDate(now);
    const date = toWarsawDayKey(now);
    const { window, limits, preferredMissing } = await resolveWalkInWindow(input.barberId, date, nowMinute, input.windowStartMinute);
    if (!window) return { error: "Barber nie ma już wolnego miejsca. Odśwież tablicę." };
    if (preferredMissing) return { error: "To okno jest już zajęte. Odśwież tablicę." };

    const startMinute = walkInStartMinute(window, nowMinute);
    const time = minutesToTimeString(startMinute);

    const [services, promotions] = await Promise.all([
        prisma.service.findMany({
            where: { id: { in: Array.from(new Set(input.serviceIds)) }, isActive: true },
            include: { barberOverrides: { where: { barberId: input.barberId }, take: 1 } },
        }),
        getActiveServicePromotions(),
    ]);
    if (services.length === 0) return { error: "Wybrane usługi są nieaktywne. Odśwież tablicę." };
    const quote = quoteBooking({ services: services.map((s) => ({ ...s, override: s.barberOverrides[0] ?? null })), promotions, startTime: window.isNow ? now : parseWarsawTimeToUTC(date, time) });
    const fit = walkInFit({ startMinute, blockMinutes: quote.blockMinutes, window, limits });
    if (fit.status === "BLOCKED") return { error: `${fit.reason}. Wybierz krótszą usługę albo innego barbera.` };
    if (fit.status === "OVERTIME" && !input.confirmOvertime) {
        return {
            code: "OVERTIME",
            overtimeMinutes: fit.overtimeMinutes,
            error: `Usługa przekracza czas pracy barbera o ${fit.overtimeMinutes} min. Potwierdź, aby wydłużyć zmianę do ${minutesToTimeString(fit.endMinute)}.`,
        };
    }

    const created = await createWalkInAction({
        barberId: input.barberId,
        time,
        serviceIds: input.serviceIds,
        name: input.name,
        phone: input.phone,
        extendShiftToFit: fit.status === "OVERTIME",
    });
    if (!created.success || !created.reservationId) return { error: created.error ?? "Nie udało się zapisać walk-ina." };

    if (!window.isNow) return { success: true, started: false, time };
    const started = await updateAppointmentStatus(created.reservationId, "IN_PROGRESS");
    if ("error" in started && started.error) return { success: true, started: false, time, error: `Walk-in zapisany na ${time}, ale nie rozpoczęto wizyty: ${started.error}` };
    return { success: true, started: true, time };
}
