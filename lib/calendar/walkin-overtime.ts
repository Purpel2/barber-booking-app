import "server-only";
import { prisma } from "@/lib/prisma";
import { getBarberDailySchedule } from "@/lib/staff/schedules";
import { getBlockedRangesForTarget } from "@/lib/calendar/blocked-slots";
import { getSalonOpeningHours, isoDayOfWeekFromKey, openingForDay } from "@/lib/settings/opening-hours";
import { warsawDayBounds } from "@/lib/admin/warsaw-range";
import { getMinutesFromDate } from "@/lib/time-utils";
import { computeTailWindow, type BusyRange, type TailWindow } from "@/lib/admin/fast-walkin";

/**
 * Ogon dnia barbera do walk-inu w nadgodzinach (zostało < 15 min zmiany albo zmiana minęła).
 * Te same źródła co grafik dnia i kalendarz: wizyty, przerwy, nieobecności częściowe, blokady, godziny otwarcia.
 * null = barber dziś nie pracuje albo nie ma miejsca nawet po zmianie.
 */
export async function loadBarberTailWindow(barberId: string, date: string, nowMinute: number): Promise<TailWindow | null> {
    const schedule = await getBarberDailySchedule(barberId, date);
    if (!schedule.workHours) return null;
    const dayOfWeek = isoDayOfWeekFromKey(date);
    const { start, end } = warsawDayBounds(date);
    const [opening, blocked, visits] = await Promise.all([
        getSalonOpeningHours().then((h) => openingForDay(h, dayOfWeek)),
        getBlockedRangesForTarget({ dateStr: date, dayOfWeek, barberId }),
        prisma.reservation.findMany({
            where: { barberId, status: { in: ["CONFIRMED", "PENDING_PAYMENT", "IN_PROGRESS"] }, startTime: { lt: end }, endTime: { gt: start } },
            select: { startTime: true, endTime: true },
        }),
    ]);
    if (blocked.isHoliday) return null;
    const busy: BusyRange[] = [
        ...visits.map((v) => ({ startMinute: getMinutesFromDate(v.startTime), endMinute: getMinutesFromDate(v.endTime) || 1440, kind: "VISIT" as const })),
        ...schedule.breaks.map((b) => ({ startMinute: b.startMinute, endMinute: b.endMinute, kind: "BLOCK" as const })),
        ...schedule.partialDayOffRanges.map((r) => ({ startMinute: r.startMinute, endMinute: r.endMinute, kind: "BLOCK" as const })),
        ...blocked.blockedRanges.map((r) => ({ startMinute: r.startMinute, endMinute: r.endMinute, kind: "BLOCK" as const })),
    ];
    return computeTailWindow({
        workStartMinute: schedule.workHours.startMinute,
        workEndMinute: schedule.workHours.endMinute,
        closingMinute: opening.isOpen ? opening.closeMinute : schedule.workHours.endMinute,
        earliestMinute: nowMinute - (nowMinute % 5),
        busy,
    });
}
