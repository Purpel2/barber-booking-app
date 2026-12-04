import { clipBreaksToShift, parseShiftBreaks } from "@/lib/staff/shift-breaks";
import { warsawDayBounds } from "@/lib/admin/warsaw-range";
import { prisma } from "@/lib/prisma";
import { clampToOpening, getSalonOpeningHours, isoDayOfWeekFromKey, openingForDay, type OpeningHour } from "@/lib/settings/opening-hours";

export interface BarberDailyScheduleResult {
    barberId: string;
    dateStr: string;
    isDayOff: boolean;
    dayOffReason?: string | null;
    workHours: { startMinute: number; endMinute: number } | null;
    breaks: { id?: string; startMinute: number; endMinute: number; name: string }[];
    partialDayOffRanges: { startMinute: number; endMinute: number; reason?: string | null }[];
    substitution?: {
        isSubstituted: boolean;
        substituteBarberId: string;
        substituteBarberName: string;
        notes?: string | null;
    } | null;
}

/**
 * Zwraca pełny harmonogram pracy fryzjera na dany dzień,
 * uwzględniając:
 * 1. Urlopy całodniowe i częściowe (BarberDayOff)
 * 2. Zastępstwa pracownicze (BarberSubstitution)
 * 3. Nadpisania dnia pracy (BarberDayOverride)
 * 4. Grafik tygodniowy (BarberSchedule)
 * 5. Wiele przerw w ciągu dnia (BarberBreak)
 * 6. Godziny otwarcia salonu (SalonOpeningHour) — zewnętrzna granica: zamknięty dzień = wolne, godziny przycięte
 */
export async function getBarberDailySchedule(
    barberId: string,
    dateStr: string
): Promise<BarberDailyScheduleResult> {
    const { start: dayStart, end: dayEndExclusive } = warsawDayBounds(dateStr);
    const dayEnd = new Date(dayEndExclusive.getTime() - 1);

    const dayOfWeek = isoDayOfWeekFromKey(dateStr);

    const [barber, dayOffs, substitution, dayOverride, weeklySchedule, openingHours] = await Promise.all([
        prisma.barber.findUnique({ where: { id: barberId }, select: SCHEDULE_BARBER_SELECT }),
        prisma.barberDayOff.findMany({
            where: {
                barberId,
                startDate: { lte: dayEnd },
                endDate: { gte: dayStart },
            },
        }),
        prisma.barberSubstitution.findFirst({
            where: {
                absentBarberId: barberId,
                startDate: { lte: dayEnd },
                endDate: { gte: dayStart },
            },
            include: SCHEDULE_SUBSTITUTION_INCLUDE,
        }),
        prisma.barberDayOverride.findUnique({
            where: {
                barberId_date: { barberId, date: dateStr },
            },
        }),
        prisma.barberSchedule.findUnique({
            where: {
                barberId_dayOfWeek: { barberId, dayOfWeek },
            },
            include: SCHEDULE_WEEKLY_INCLUDE,
        }),
        getSalonOpeningHours(),
    ]);
    return resolveDailySchedule({ barberId, dateStr, barber, dayOffs, substitution, dayOverride, weeklySchedule, openingHours });
}

export const SCHEDULE_BARBER_SELECT = { id: true, name: true, isActive: true, breakStartMinute: true, breakEndMinute: true } as const;
export const SCHEDULE_SUBSTITUTION_INCLUDE = { substituteBarber: { select: { id: true, name: true } } } as const;
export const SCHEDULE_WEEKLY_INCLUDE = { breaks: { orderBy: { startMinute: "asc" as const } } } as const;

export interface DailyScheduleInput {
    barberId: string;
    dateStr: string;
    barber: { id: string; name: string; isActive: boolean; breakStartMinute: number | null; breakEndMinute: number | null } | null;
    dayOffs: { isAllDay: boolean; startMinute: number | null; endMinute: number | null; reason: string | null }[];
    substitution: { substituteBarberId: string; notes: string | null; substituteBarber: { id: string; name: string } } | null;
    dayOverride: { isWorking: boolean; startMinute: number; endMinute: number; breaks?: unknown } | null;
    weeklySchedule: { isWorking: boolean; startMinute: number; endMinute: number; breaks: { id: string; startMinute: number; endMinute: number; name: string }[] } | null;
    openingHours: OpeningHour[];
}

/**
 * Czysta reguła grafiku dnia (bez bazy) — jedno źródło prawdy dla pojedynczego dnia i dla zakresów.
 */
export function resolveDailySchedule(input: DailyScheduleInput): BarberDailyScheduleResult {
    const { barberId, dateStr, barber, dayOffs, dayOverride, weeklySchedule, openingHours } = input;
    const substitutions = input.substitution;
    const dayOfWeek = isoDayOfWeekFromKey(dateStr);
    const opening = openingForDay(openingHours, dayOfWeek);

    if (!barber || !barber.isActive) {
        return {
            barberId,
            dateStr,
            isDayOff: true,
            dayOffReason: "Fryzjer nieaktywny",
            workHours: null,
            breaks: [],
            partialDayOffRanges: [],
            substitution: null,
        };
    }

    let isDayOff = false;
    let dayOffReason: string | null = null;
    const partialDayOffRanges: { startMinute: number; endMinute: number; reason?: string | null }[] = [];

    for (const d of dayOffs) {
        if (d.isAllDay) {
            isDayOff = true;
            dayOffReason = d.reason || "Urlop / Dzień wolny";
            break;
        } else if (d.startMinute != null && d.endMinute != null) {
            partialDayOffRanges.push({
                startMinute: d.startMinute,
                endMinute: d.endMinute,
                reason: d.reason || "Częściowa nieobecność",
            });
        }
    }

    let substitutionInfo = null;
    if (substitutions) {
        substitutionInfo = {
            isSubstituted: true,
            substituteBarberId: substitutions.substituteBarberId,
            substituteBarberName: substitutions.substituteBarber.name,
            notes: substitutions.notes,
        };
    }

    if (isDayOff) {
        return {
            barberId,
            dateStr,
            isDayOff: true,
            dayOffReason,
            workHours: null,
            breaks: [],
            partialDayOffRanges,
            substitution: substitutionInfo,
        };
    }

    let workHours: { startMinute: number; endMinute: number } | null = null;
    const breaksList: { id?: string; startMinute: number; endMinute: number; name: string }[] = [];
    let explicitBreaks = false;

    if (dayOverride) {
        if (dayOverride.isWorking) {
            workHours = {
                startMinute: dayOverride.startMinute,
                endMinute: dayOverride.endMinute,
            };
            const own = parseShiftBreaks(dayOverride.breaks);
            explicitBreaks = own !== null;
            const source = own ?? (weeklySchedule?.breaks ?? []).map((b) => ({ id: b.id, startMinute: b.startMinute, endMinute: b.endMinute, name: b.name }));
            for (const b of clipBreaksToShift(source, workHours.startMinute, workHours.endMinute)) breaksList.push(b);
        }
    } else if (weeklySchedule) {
        if (weeklySchedule.isWorking) {
            workHours = {
                startMinute: weeklySchedule.startMinute,
                endMinute: weeklySchedule.endMinute,
            };

            if (weeklySchedule.breaks.length > 0) {
                for (const b of weeklySchedule.breaks) {
                    breaksList.push({
                        id: b.id,
                        startMinute: b.startMinute,
                        endMinute: b.endMinute,
                        name: b.name,
                    });
                }
            }
        }
    } else {
        if (dayOfWeek >= 1 && dayOfWeek <= 5) {
            workHours = { startMinute: 480, endMinute: 1080 };
        } else if (dayOfWeek === 6) {
            workHours = { startMinute: 540, endMinute: 960 };
        }
    }

    const salonClosed = !opening.isOpen;
    const extraDayWhenClosed = Boolean(dayOverride?.isWorking) && salonClosed;
    workHours = extraDayWhenClosed ? workHours : clampToOpening(workHours, opening);

    if (!explicitBreaks && breaksList.length === 0 && barber.breakStartMinute != null && barber.breakEndMinute != null) {
        breaksList.push({
            startMinute: barber.breakStartMinute,
            endMinute: barber.breakEndMinute,
            name: "Przerwa obiadowa",
        });
    }

    return {
        barberId,
        dateStr,
        isDayOff: workHours === null,
        dayOffReason: workHours === null ? (salonClosed ? "Salon zamknięty" : "Dzień wolny od pracy") : null,
        workHours,
        breaks: breaksList,
        partialDayOffRanges,
        substitution: substitutionInfo,
    };
}
