import { prisma } from "@/lib/prisma";
import { timed } from "@/lib/perf/timing";
import { getBarberDailySchedule, type BarberDailyScheduleResult } from "@/lib/staff/schedules";
import { getBlockedRangesForTarget, type BlockedRangesResult } from "@/lib/calendar/blocked-slots";
import { getActiveReservationBlockCondition } from "@/lib/reservations/pending-expiration";
import { isoDayOfWeekFromKey } from "@/lib/settings/opening-hours-shared";
import { warsawDayBounds } from "@/lib/admin/warsaw-range";
import { getMinutesFromDate, minutesToTimeString } from "@/lib/time-utils";
import { toWarsawDayKey } from "@/lib/db/locks";
import { SLOT_STEP } from "@/lib/booking/slot-grid";

export { SLOT_STEP };

export interface DayAvailability {
    success: boolean;
    isWorking: boolean;
    reason: string | null;
    slots: string[];
    unavailableSlots: string[];
    pastSlots: string[];
    allPassedForToday: boolean;
    slotsUnavailableByDuration: string[];
    slotsUnavailableByReservation: string[];
}

export interface BusyRange {
    start: number;
    end: number;
}

const EMPTY: Omit<DayAvailability, "isWorking" | "reason"> = {
    success: true,
    slots: [],
    unavailableSlots: [],
    pastSlots: [],
    allPassedForToday: false,
    slotsUnavailableByDuration: [],
    slotsUnavailableByReservation: [],
};

function warsawNow(now: Date) {
    return { dayKey: toWarsawDayKey(now), minute: getMinutesFromDate(now) };
}

/** Czysta funkcja siatki slotów – testowalna bez bazy. */
export function buildDayGrid(input: {
    dateStr: string;
    workHours: { startMinute: number; endMinute: number };
    busy: BusyRange[];
    durationNeeded: number;
    now?: Date;
    leadMinutes?: number;
}): Omit<DayAvailability, "success" | "isWorking" | "reason"> {
    const { dateStr, workHours, busy } = input;
    const need = input.durationNeeded > 0 ? input.durationNeeded : 30;
    const lead = Math.max(0, input.leadMinutes ?? 0);
    const { dayKey: todayKey, minute: nowMinute } = warsawNow(new Date((input.now ?? new Date()).getTime() + lead * 60_000));
    const wholeDayPast = lead > 0 && dateStr < todayKey;
    const isToday = dateStr === todayKey;

    const slots: string[] = [];
    const unavailableSlots: string[] = [];
    const pastSlots: string[] = [];
    const slotsUnavailableByDuration: string[] = [];
    const slotsUnavailableByReservation: string[] = [];

    for (let t = workHours.startMinute; t < workHours.endMinute; t += SLOT_STEP) {
        const time = minutesToTimeString(t);
        slots.push(time);
        if (wholeDayPast || (isToday && t <= nowMinute)) {
            unavailableSlots.push(time);
            pastSlots.push(time);
            continue;
        }
        const end = t + need;
        if (end > workHours.endMinute) {
            unavailableSlots.push(time);
            slotsUnavailableByDuration.push(time);
            continue;
        }
        if (busy.some((b) => t < b.end && end > b.start)) {
            unavailableSlots.push(time);
            const startTaken = busy.some((b) => t < b.end && t + SLOT_STEP > b.start);
            (startTaken ? slotsUnavailableByReservation : slotsUnavailableByDuration).push(time);
        }
    }
    return {
        slots,
        unavailableSlots,
        pastSlots,
        allPassedForToday: (isToday || wholeDayPast) && slots.length > 0 && pastSlots.length === slots.length,
        slotsUnavailableByDuration,
        slotsUnavailableByReservation,
    };
}

/** Zajęte przedziały dnia (minuty od północy w Warszawie). */
export function collectBusyRanges(
    schedule: Pick<BarberDailyScheduleResult, "breaks" | "partialDayOffRanges">,
    blocked: BlockedRangesResult,
    reservations: { startTime: Date; endTime: Date }[],
    dateStr: string
): BusyRange[] {
    const busy: BusyRange[] = [];
    for (const r of reservations) {
        const start = toWarsawDayKey(r.startTime) < dateStr ? 0 : getMinutesFromDate(r.startTime);
        const end = toWarsawDayKey(r.endTime) > dateStr ? 1440 : getMinutesFromDate(r.endTime);
        if (end > start) busy.push({ start, end });
    }
    for (const b of schedule.breaks) if (b.endMinute > b.startMinute) busy.push({ start: b.startMinute, end: b.endMinute });
    for (const p of schedule.partialDayOffRanges) busy.push({ start: p.startMinute, end: p.endMinute });
    for (const b of blocked.blockedRanges) if (b.endMinute > b.startMinute) busy.push({ start: b.startMinute, end: b.endMinute });
    return busy;
}

/**
 * Dostępność barbera w danym dniu: grafik, blokady, istniejące wizyty i sloty, w których mieści się wizyta o podanej długości.
 * Uwzględnia minione godziny i minimalne wyprzedzenie rezerwacji.
 */
export async function getBarberDayAvailability(barberId: string, dateStr: string, durationNeeded: number, now = new Date(), leadMinutes = 0): Promise<DayAvailability> {
    if (dateStr < toWarsawDayKey(now)) return { ...EMPTY, isWorking: false, reason: "Wybrany dzień już minął" };

    const { start, end } = warsawDayBounds(dateStr);
    const [schedule, blocked, reservations] = await timed(`availability ${barberId} ${dateStr}`, () => Promise.all([
        getBarberDailySchedule(barberId, dateStr),
        getBlockedRangesForTarget({ dateStr, dayOfWeek: isoDayOfWeekFromKey(dateStr), barberId }),
        prisma.reservation.findMany({
            where: { barberId, ...getActiveReservationBlockCondition(now), startTime: { lt: end }, endTime: { gt: start } },
            select: { startTime: true, endTime: true },
        }),
    ]));

    if (blocked.isHoliday) return { ...EMPTY, isWorking: false, reason: blocked.holidayName ? `Salon nieczynny: ${blocked.holidayName}` : "Salon nieczynny" };
    if (schedule.isDayOff || !schedule.workHours) {
        return { ...EMPTY, isWorking: false, reason: schedule.dayOffReason || "Barber nie pracuje w tym dniu" };
    }

    const grid = buildDayGrid({ dateStr, workHours: schedule.workHours, busy: collectBusyRanges(schedule, blocked, reservations, dateStr), durationNeeded, now, leadMinutes });
    return { success: true, isWorking: true, reason: null, ...grid };
}

/**
 * „Dowolny barber”: godzina jest wolna, jeśli jest wolna u co najmniej jednego barbera,
 * który wykonuje wszystkie wybrane usługi (długość wizyty liczy wywołujący dla każdego barbera).
 */
export function mergeAnyBarberDays(days: DayAvailability[]): DayAvailability {
    const working = days.filter((d) => d.success && d.isWorking);
    if (working.length === 0) {
        return { ...EMPTY, isWorking: false, reason: days.find((d) => d.reason)?.reason ?? "Brak wolnych barberów w tym dniu" };
    }
    const all = Array.from(new Set(working.flatMap((d) => d.slots))).sort();
    const freeSomewhere = (t: string) => working.some((d) => d.slots.includes(t) && !d.unavailableSlots.includes(t));
    const everywhere = (list: keyof DayAvailability, t: string) =>
        working.every((d) => !d.slots.includes(t) || (d[list] as string[]).includes(t));
    const unavailableSlots = all.filter((t) => !freeSomewhere(t));
    const pastSlots = unavailableSlots.filter((t) => everywhere("pastSlots", t));
    return {
        success: true,
        isWorking: true,
        reason: null,
        slots: all,
        unavailableSlots,
        pastSlots,
        allPassedForToday: all.length > 0 && pastSlots.length === all.length,
        slotsUnavailableByDuration: unavailableSlots.filter((t) => !pastSlots.includes(t) && !everywhere("slotsUnavailableByReservation", t)),
        slotsUnavailableByReservation: unavailableSlots.filter((t) => !pastSlots.includes(t) && everywhere("slotsUnavailableByReservation", t)),
    };
}

/** Zajęte minuty barbera w dniu (suma długości aktywnych wizyt) – kryterium „najmniej obłożony”. */
export async function countBarberDayLoad(barberIds: string[], dateStr: string): Promise<Map<string, number>> {
    const { start, end } = warsawDayBounds(dateStr);
    const rows = await prisma.reservation.findMany({
        where: { barberId: { in: barberIds }, ...getActiveReservationBlockCondition(), startTime: { gte: start, lt: end } },
        select: { barberId: true, startTime: true, endTime: true },
    });
    const minutes = new Map(barberIds.map((id) => [id, 0]));
    for (const r of rows) {
        minutes.set(r.barberId, (minutes.get(r.barberId) ?? 0) + Math.max(0, Math.round((r.endTime.getTime() - r.startTime.getTime()) / 60_000)));
    }
    return minutes;
}

/**
 * Minimalne wyprzedzenie rezerwacji klienta w minutach (ustawienie salonu `minBookingHoursAhead`).
 * Dotyczy tylko ścieżek klienta – recepcja może wpisać wizytę na zaraz.
 */
export async function getClientBookingLeadMinutes(): Promise<number> {
    const s = await prisma.salonSettings.findUnique({ where: { id: "default" }, select: { minBookingHoursAhead: true } });
    return Math.max(0, Math.round((s?.minBookingHoursAhead ?? 0) * 60));
}
