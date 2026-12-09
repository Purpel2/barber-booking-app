import { prisma } from "@/lib/prisma";
import { getMinutesFromDate, minutesToTimeString } from "@/lib/time-utils";
import { isoDayOfWeekFromKey } from "@/lib/settings/opening-hours-shared";
import { toWarsawDayKey } from "@/lib/db/locks";

export interface ScheduleCollision {
    reservationId: string;
    clientName: string;
    date: string;
    time: string;
    reason: string;
}

export interface WeeklyDay {
    dayOfWeek: number;
    isWorking: boolean;
    startMinute: number;
    endMinute: number;
    breaks?: { startMinute: number; endMinute: number; name?: string }[];
}

export interface CollisionCandidate {
    id: string;
    startTime: Date;
    endTime: Date;
    clientName: string;
}

const overlaps = (aStart: number, aEnd: number, bStart: number, bEnd: number) => aStart < bEnd && bStart < aEnd;

/** Czysta funkcja: które wizyty nie mieszczą się w nowym grafiku. `days` – tylko dni, które się zmieniają. */
export function findScheduleCollisions(reservations: CollisionCandidate[], days: WeeklyDay[], overrideDates: Set<string>): ScheduleCollision[] {
    const byDay = new Map(days.map((d) => [d.dayOfWeek, d]));
    const out: ScheduleCollision[] = [];
    for (const r of reservations) {
        const date = toWarsawDayKey(r.startTime);
        if (overrideDates.has(date)) continue;
        const day = byDay.get(isoDayOfWeekFromKey(date));
        if (!day) continue;
        const start = getMinutesFromDate(r.startTime);
        const endRaw = getMinutesFromDate(r.endTime);
        const end = toWarsawDayKey(r.endTime) !== date || endRaw === 0 ? 1440 : endRaw;
        let reason: string | null = null;
        if (!day.isWorking) reason = "Dzień wolny w nowym grafiku";
        else if (start < day.startMinute || end > day.endMinute)
            reason = `Poza godzinami pracy ${minutesToTimeString(day.startMinute)}–${minutesToTimeString(day.endMinute)}`;
        else {
            const hit = (day.breaks ?? []).find((b) => b.endMinute > b.startMinute && overlaps(start, end, b.startMinute, b.endMinute));
            if (hit) reason = `Koliduje z przerwą ${hit.name ? `„${hit.name}” ` : ""}${minutesToTimeString(hit.startMinute)}–${minutesToTimeString(hit.endMinute)}`;
        }
        if (reason) out.push({ reservationId: r.id, clientName: r.clientName, date, time: minutesToTimeString(start), reason });
    }
    return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

/** Przyszłe aktywne wizyty barbera + daty wyjątków grafiku. */
export async function loadScheduleCollisionInputs(barberId: string, now = new Date()): Promise<{ reservations: CollisionCandidate[]; overrideDates: Set<string> }> {
    const [rows, overrides] = await Promise.all([
        prisma.reservation.findMany({
            where: { barberId, startTime: { gte: now }, status: { in: ["CONFIRMED", "PENDING_PAYMENT", "IN_PROGRESS"] } },
            select: { id: true, startTime: true, endTime: true, user: { select: { fullName: true } } },
            orderBy: { startTime: "asc" },
            take: 2000,
        }),
        prisma.barberDayOverride.findMany({ where: { barberId, date: { gte: toWarsawDayKey(now) } }, select: { date: true } }),
    ]);
    return {
        reservations: rows.map((r) => ({ id: r.id, startTime: r.startTime, endTime: r.endTime, clientName: r.user.fullName })),
        overrideDates: new Set(overrides.map((o) => o.date)),
    };
}
