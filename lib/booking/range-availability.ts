import "server-only";
import { prisma } from "@/lib/prisma";
import { timed } from "@/lib/perf/timing";
import {
    resolveDailySchedule,
    SCHEDULE_BARBER_SELECT,
    SCHEDULE_SUBSTITUTION_INCLUDE,
    SCHEDULE_WEEKLY_INCLUDE,
    type BarberDailyScheduleResult,
} from "@/lib/staff/schedules";
import { resolveBlockedRanges } from "@/lib/calendar/blocked-slots";
import { getSalonOpeningHours, isoDayOfWeekFromKey } from "@/lib/settings/opening-hours";
import { getActiveReservationBlockCondition } from "@/lib/reservations/pending-expiration";
import { addDaysToDayKey, warsawDayBounds, warsawRangeBounds } from "@/lib/admin/warsaw-range";
import { toWarsawDayKey } from "@/lib/db/locks";
import { buildDayGrid, collectBusyRanges, type DayAvailability } from "@/lib/booking/availability";

export const MAX_RANGE_DAYS = 62;

/** Kolejne dni od podanego (z limitem długości zakresu). */
export function dayKeysFrom(fromKey: string, count: number): string[] {
    return Array.from({ length: Math.max(0, Math.min(count, MAX_RANGE_DAYS)) }, (_, i) => addDaysToDayKey(fromKey, i));
}

export type RangeAvailability = Map<string, Map<string, DayAvailability>>;

const NOT_WORKING = (reason: string): DayAvailability => ({
    success: true,
    isWorking: false,
    reason,
    slots: [],
    unavailableSlots: [],
    pastSlots: [],
    allPassedForToday: false,
    slotsUnavailableByDuration: [],
    slotsUnavailableByReservation: [],
});

/** Dostępność wielu barberów w wielu dniach jednym zestawem zapytań do bazy. */
export async function getRangeAvailability(params: {
    barberIds: string[];
    dateKeys: string[];
    durationFor: (barberId: string) => number;
    excludeReservationId?: string;
    now?: Date;
}): Promise<RangeAvailability> {
    const now = params.now ?? new Date();
    const out: RangeAvailability = new Map(params.barberIds.map((id) => [id, new Map<string, DayAvailability>()]));
    const keys = [...new Set(params.dateKeys)].sort().slice(0, MAX_RANGE_DAYS);
    if (keys.length === 0 || params.barberIds.length === 0) return out;

    const { start, end } = warsawRangeBounds(keys[0], keys[keys.length - 1]);
    const lastMs = end.getTime() - 1;
    const days = keys.map((k) => ({ key: k, dow: isoDayOfWeekFromKey(k), bounds: warsawDayBounds(k) }));

    const [barbers, dayOffs, substitutions, overrides, weekly, openingHours, holidays, blocks, reservations] = await timed(
        `range-availability ${params.barberIds.length}x${keys.length}`,
        () =>
            Promise.all([
                prisma.barber.findMany({ where: { id: { in: params.barberIds } }, select: SCHEDULE_BARBER_SELECT }),
                prisma.barberDayOff.findMany({ where: { barberId: { in: params.barberIds }, startDate: { lte: new Date(lastMs) }, endDate: { gte: start } } }),
                prisma.barberSubstitution.findMany({
                    where: { absentBarberId: { in: params.barberIds }, startDate: { lte: new Date(lastMs) }, endDate: { gte: start } },
                    include: SCHEDULE_SUBSTITUTION_INCLUDE,
                }),
                prisma.barberDayOverride.findMany({ where: { barberId: { in: params.barberIds }, date: { in: keys } } }),
                prisma.barberSchedule.findMany({ where: { barberId: { in: params.barberIds } }, include: SCHEDULE_WEEKLY_INCLUDE }),
                getSalonOpeningHours(),
                prisma.salonHoliday.findMany({ where: { isClosed: true }, select: { date: true, name: true } }),
                prisma.timeSlotBlock.findMany({ where: { isActive: true } }),
                prisma.reservation.findMany({
                    where: {
                        barberId: { in: params.barberIds },
                        ...getActiveReservationBlockCondition(now),
                        startTime: { lt: end },
                        endTime: { gt: start },
                        ...(params.excludeReservationId ? { id: { not: params.excludeReservationId } } : {}),
                    },
                    select: { barberId: true, startTime: true, endTime: true },
                }),
            ])
    );

    const todayKey = toWarsawDayKey(now);
    for (const barberId of params.barberIds) {
        const barber = barbers.find((b) => b.id === barberId) ?? null;
        const perDay = out.get(barberId)!;
        const need = params.durationFor(barberId);
        for (const d of days) {
            if (d.key < todayKey) {
                perDay.set(d.key, NOT_WORKING("Wybrany dzień już minął"));
                continue;
            }
            const dayEnd = d.bounds.end.getTime() - 1;
            const overlaps = (x: { startDate: Date; endDate: Date }) => x.startDate.getTime() <= dayEnd && x.endDate.getTime() >= d.bounds.start.getTime();
            const schedule: BarberDailyScheduleResult = resolveDailySchedule({
                barberId,
                dateStr: d.key,
                barber,
                dayOffs: dayOffs.filter((x) => x.barberId === barberId && overlaps(x)),
                substitution: substitutions.find((x) => x.absentBarberId === barberId && overlaps(x)) ?? null,
                dayOverride: overrides.find((x) => x.barberId === barberId && x.date === d.key) ?? null,
                weeklySchedule: weekly.find((x) => x.barberId === barberId && x.dayOfWeek === d.dow) ?? null,
                openingHours,
            });
            const blocked = resolveBlockedRanges({ holidays, blocks, dateStr: d.key, dayOfWeek: d.dow, barberId });
            if (blocked.isHoliday) {
                perDay.set(d.key, NOT_WORKING(blocked.holidayName ? `Salon nieczynny: ${blocked.holidayName}` : "Salon nieczynny"));
                continue;
            }
            if (schedule.isDayOff || !schedule.workHours) {
                perDay.set(d.key, NOT_WORKING(schedule.dayOffReason || "Barber nie pracuje w tym dniu"));
                continue;
            }
            const dayReservations = reservations.filter(
                (r) => r.barberId === barberId && r.startTime.getTime() < d.bounds.end.getTime() && r.endTime.getTime() > d.bounds.start.getTime()
            );
            const grid = buildDayGrid({
                dateStr: d.key,
                workHours: schedule.workHours,
                busy: collectBusyRanges(schedule, blocked, dayReservations, d.key),
                durationNeeded: need,
                now,
            });
            perDay.set(d.key, { success: true, isWorking: true, reason: null, ...grid });
        }
    }
    return out;
}

/** Wolne godziny startu (HH:mm) z wyniku dnia. */
export function freeSlots(day: DayAvailability | undefined): string[] {
    if (!day?.isWorking) return [];
    const taken = new Set(day.unavailableSlots);
    return day.slots.filter((t) => !taken.has(t));
}
