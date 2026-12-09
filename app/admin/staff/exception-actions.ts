"use server";

import { notifyClientWithChangeOffer } from "@/lib/reservations/notify-change-offer";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { notifyBarberScheduleChange } from "@/lib/staff/notify-staff";
import { toWarsawDayKey } from "@/lib/db/locks";
import { getMinutesFromDate, minutesToTimeString } from "@/lib/time-utils";
import { addDaysToDayKey, warsawDayStart, warsawRangeBounds, weekStartDayKey } from "@/lib/admin/warsaw-range";
import { getBarberDayAvailabilityAction, rescheduleAppointmentAction } from "@/app/admin/calendar/reschedule-actions";
import {
    enumerateDayKeys,
    findExceptionCollisions,
    type ScheduleExceptionType,
} from "@/lib/staff/schedule-exceptions";
import { getSalonOpeningHours, isoDayOfWeekFromKey, openingForDay } from "@/lib/settings/opening-hours";

export interface ScheduleExceptionInput {
    barberId: string;
    type: ScheduleExceptionType;
    startDate: string;
    endDate: string;
    startMinute?: number;
    endMinute?: number;
    reason?: string;
}

export interface ExceptionCollisionItem {
    reservationId: string;
    date: string;
    time: string;
    endTime: string;
    clientName: string;
    hasPhone: boolean;
    services: string;
    status: string;
    candidates: { barberId: string; barberName: string }[];
}

export interface ScheduleExceptionItem {
    id: string;
    kind: ScheduleExceptionType;
    barberId: string;
    barberName: string;
    startDate: string;
    endDate: string;
    startMinute: number | null;
    endMinute: number | null;
    reason: string | null;
    isExtraDay?: boolean;
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 62;
const MAX_COLLISIONS_WITH_CANDIDATES = 25;
const ACTIVE_STATUSES = ["CONFIRMED", "PENDING_PAYMENT", "IN_PROGRESS"] as const;

function validateInput(input: ScheduleExceptionInput): string | null {
    if (!DAY_KEY_RE.test(input.startDate) || !DAY_KEY_RE.test(input.endDate) || input.startDate > input.endDate) {
        return "Nieprawidłowy zakres dat.";
    }
    if (enumerateDayKeys(input.startDate, input.endDate).length > MAX_RANGE_DAYS) {
        return `Maksymalny zakres jednego wyjątku to ${MAX_RANGE_DAYS} dni.`;
    }
    if (input.type !== "ABSENCE") {
        const { startMinute, endMinute } = input;
        if (startMinute == null || endMinute == null || startMinute < 0 || endMinute > 1440 || startMinute >= endMinute) {
            return "Podaj poprawne godziny (od < do).";
        }
    }
    return null;
}

async function loadCollisions(input: ScheduleExceptionInput): Promise<ExceptionCollisionItem[]> {
    const { start, end } = warsawRangeBounds(input.startDate, input.endDate);
    const reservations = await prisma.reservation.findMany({
        where: {
            barberId: input.barberId,
            status: { in: [...ACTIVE_STATUSES] },
            startTime: { gte: start, lt: end },
        },
        include: {
            user: { select: { fullName: true, phoneBody: true } },
            services: { include: { service: { select: { name: true } } } },
        },
        orderBy: { startTime: "asc" },
    });

    const colliding = findExceptionCollisions(
        input,
        reservations.map((r) => ({
            id: r.id,
            dayKey: toWarsawDayKey(r.startTime),
            startMinute: getMinutesFromDate(r.startTime),
            endMinute: getMinutesFromDate(r.endTime) || 1440,
        }))
    );
    const byId = new Map(reservations.map((r) => [r.id, r]));

    const otherBarbers = await prisma.barber.findMany({
        where: { isActive: true, id: { not: input.barberId } },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
    });

    const items: ExceptionCollisionItem[] = [];
    for (const [index, c] of colliding.entries()) {
        const r = byId.get(c.id)!;
        const duration = Math.max(15, Math.round((r.endTime.getTime() - r.startTime.getTime()) / 60000));
        const candidates: ExceptionCollisionItem["candidates"] = [];

        if (index < MAX_COLLISIONS_WITH_CANDIDATES && r.status !== "IN_PROGRESS") {
            const availability = await Promise.all(
                otherBarbers.map(async (b) => {
                    const day = await getBarberDayAvailabilityAction({
                        barberId: b.id,
                        dateStr: c.dayKey,
                        durationMinutes: duration,
                    });
                    const slot = day.slots.find((s) => s.minute === c.startMinute);
                    return slot?.canFit ? { barberId: b.id, barberName: b.name } : null;
                })
            );
            candidates.push(...availability.filter((x): x is { barberId: string; barberName: string } => x !== null));
        }

        items.push({
            reservationId: r.id,
            date: c.dayKey,
            time: minutesToTimeString(c.startMinute),
            endTime: minutesToTimeString(Math.min(c.endMinute, 1439)),
            clientName: r.user.fullName || "Klient",
            hasPhone: Boolean(r.user.phoneBody),
            services: r.services.map((s) => s.service.name).join(", "),
            status: r.status,
            candidates,
        });
    }
    return items;
}

/** Podgląd kolizji przed zapisem (ten sam modal). */
export async function previewScheduleExceptionAction(
    input: ScheduleExceptionInput
): Promise<{ error?: string; collisions?: ExceptionCollisionItem[]; salonClosedDays?: string[] }> {
    await assertPermission("MANAGE_SCHEDULES");
    const invalid = validateInput(input);
    if (invalid) return { error: invalid };
    const [collisions, salonClosedDays] = await Promise.all([loadCollisions(input), loadSalonClosedDays(input)]);
    return { collisions, salonClosedDays };
}

/** Dni wyjątku „Inne godziny”, w które salon jest zamknięty: barber przyjmuje wtedy wyłącznie w godzinach wyjątku. */
async function loadSalonClosedDays(input: ScheduleExceptionInput): Promise<string[]> {
    if (input.type !== "HOURS") return [];
    const opening = await getSalonOpeningHours();
    return enumerateDayKeys(input.startDate, input.endDate).filter((d) => !openingForDay(opening, isoDayOfWeekFromKey(d)).isOpen);
}

/** Zapis wyjątku. Kolizje nie blokują zapisu – wracają do modala do obsłużenia. */
export async function saveScheduleExceptionAction(
    input: ScheduleExceptionInput
): Promise<{ error?: string; success?: boolean; entityId?: string; collisions?: ExceptionCollisionItem[]; salonClosedDays?: string[] }> {
    const admin = await assertPermission("MANAGE_SCHEDULES");
    const invalid = validateInput(input);
    if (invalid) return { error: invalid };

    const reason = input.reason?.trim() || null;

    try {
        let entityId = "";
        if (input.type === "ABSENCE") {
            const { start, end } = warsawRangeBounds(input.startDate, input.endDate);
            const row = await prisma.barberDayOff.create({
                data: {
                    barberId: input.barberId,
                    startDate: start,
                    endDate: new Date(end.getTime() - 1),
                    isAllDay: true,
                    reason: reason ?? "Nieobecność",
                },
            });
            entityId = row.id;
        } else if (input.type === "HOURS") {
            const days = enumerateDayKeys(input.startDate, input.endDate);
            await prisma.$transaction(
                days.map((date) =>
                    prisma.barberDayOverride.upsert({
                        where: { barberId_date: { barberId: input.barberId, date } },
                        update: { startMinute: input.startMinute!, endMinute: input.endMinute!, isWorking: true },
                        create: {
                            barberId: input.barberId,
                            date,
                            startMinute: input.startMinute!,
                            endMinute: input.endMinute!,
                            isWorking: true,
                        },
                    })
                )
            );
            entityId = `${input.barberId}:${input.startDate}..${input.endDate}`;
        } else {
            const row = await prisma.timeSlotBlock.create({
                data: {
                    title: reason ?? "Przerwa",
                    category: "OTHER",
                    scope: "BARBER",
                    barberIds: [input.barberId],
                    startDate: input.startDate,
                    endDate: input.endDate,
                    startMinute: input.startMinute!,
                    endMinute: input.endMinute!,
                    isAllDay: false,
                    isRecurring: false,
                    daysOfWeek: [],
                    reason: "Wyjątek w grafiku (przerwa)",
                    isActive: true,
                },
            });
            entityId = row.id;
        }

        await recordAuditLog({
            userId: admin.id,
            action: `SCHEDULE_EXCEPTION_${input.type}`,
            entity: input.type === "ABSENCE" ? "BarberDayOff" : input.type === "HOURS" ? "BarberDayOverride" : "TimeSlotBlock",
            entityId,
            newValues: { ...input, reason },
        });

        revalidateScheduleViews();
        const range = input.startDate === input.endDate ? input.startDate.split("-").reverse().join(".") : `${input.startDate.split("-").reverse().join(".")} – ${input.endDate.split("-").reverse().join(".")}`;
        const hours = input.startMinute != null && input.endMinute != null ? `, ${minutesToTimeString(input.startMinute)}–${minutesToTimeString(input.endMinute)}` : "";
        await notifyBarberScheduleChange(
            input.barberId,
            admin.id,
            "Zmiana w Twoim grafiku",
            input.type === "ABSENCE" ? `Nieobecność: ${range}.` : input.type === "HOURS" ? `Inne godziny pracy: ${range}${hours}.` : `Przerwa: ${range}${hours}.`
        );
        const [collisions, salonClosedDays] = await Promise.all([loadCollisions(input), loadSalonClosedDays(input)]);
        return { success: true, entityId, collisions, salonClosedDays };
    } catch (error) {
        console.error("Błąd zapisu wyjątku w grafiku:", error);
        return { error: "Nie udało się zapisać wyjątku w grafiku." };
    }
}

/** Nadchodzące wyjątki (od dziś) ze wszystkich trzech źródeł w jednym formacie. */
export async function listScheduleExceptionsAction(barberId?: string): Promise<ScheduleExceptionItem[]> {
    await assertPermission("MANAGE_SCHEDULES");
    const today = toWarsawDayKey(new Date());
    const todayStart = warsawDayStart(today);

    const [daysOff, overrides, blocks, barbers, weekly, opening] = await Promise.all([
        prisma.barberDayOff.findMany({
            where: { endDate: { gte: todayStart }, ...(barberId ? { barberId } : {}) },
            orderBy: { startDate: "asc" },
        }),
        prisma.barberDayOverride.findMany({
            where: { date: { gte: today }, ...(barberId ? { barberId } : {}) },
            orderBy: { date: "asc" },
        }),
        prisma.timeSlotBlock.findMany({
            where: {
                scope: "BARBER",
                isActive: true,
                isRecurring: false,
                endDate: { gte: today },
                ...(barberId ? { barberIds: { has: barberId } } : {}),
            },
            orderBy: { startDate: "asc" },
        }),
        prisma.barber.findMany({ select: { id: true, name: true } }),
        prisma.barberSchedule.findMany({ where: { isWorking: true, ...(barberId ? { barberId } : {}) }, select: { barberId: true, dayOfWeek: true } }),
        getSalonOpeningHours(),
    ]);
    const nameOf = new Map(barbers.map((b) => [b.id, b.name]));
    const worksWeekly = new Set(weekly.map((w) => `${w.barberId}:${w.dayOfWeek}`));
    const isExtraDay = (barber: string, date: string) => {
        const dow = isoDayOfWeekFromKey(date);
        return !worksWeekly.has(`${barber}:${dow}`) || !openingForDay(opening, dow).isOpen;
    };

    const items: ScheduleExceptionItem[] = [
        ...daysOff.map((d) => ({
            id: d.id,
            kind: (d.isAllDay ? "ABSENCE" : "BREAK") as ScheduleExceptionType,
            barberId: d.barberId,
            barberName: nameOf.get(d.barberId) ?? "–",
            startDate: toWarsawDayKey(d.startDate),
            endDate: toWarsawDayKey(d.endDate),
            startMinute: d.isAllDay ? null : d.startMinute,
            endMinute: d.isAllDay ? null : d.endMinute,
            reason: d.reason,
        })),
        ...overrides.map((o) => ({
            id: o.id,
            kind: (o.isWorking ? "HOURS" : "ABSENCE") as ScheduleExceptionType,
            barberId: o.barberId,
            barberName: nameOf.get(o.barberId) ?? "–",
            startDate: o.date,
            endDate: o.date,
            startMinute: o.isWorking ? o.startMinute : null,
            endMinute: o.isWorking ? o.endMinute : null,
            reason: o.isWorking ? "Inne godziny" : "Dzień wolny",
            isExtraDay: o.isWorking && isExtraDay(o.barberId, o.date),
        })),
        ...blocks.flatMap((b) =>
            b.barberIds.map((id) => ({
                id: b.id,
                kind: "BREAK" as ScheduleExceptionType,
                barberId: id,
                barberName: nameOf.get(id) ?? "–",
                startDate: b.startDate ?? today,
                endDate: b.endDate ?? b.startDate ?? today,
                startMinute: b.isAllDay ? null : b.startMinute,
                endMinute: b.isAllDay ? null : b.endMinute,
                reason: b.title,
            }))
        ),
    ];
    return items
        .filter((i) => !barberId || i.barberId === barberId)
        .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.barberName.localeCompare(b.barberName, "pl"));
}

/** Usuwa wyjątek ze źródła odpowiadającego jego typowi. */
export async function deleteScheduleExceptionAction(item: { id: string; kind: ScheduleExceptionType; source?: "dayOff" | "override" | "block" }) {
    const admin = await assertPermission("MANAGE_SCHEDULES");
    try {
        const [dayOff, override, block] = await Promise.all([
            prisma.barberDayOff.findUnique({ where: { id: item.id }, select: { id: true } }),
            prisma.barberDayOverride.findUnique({ where: { id: item.id }, select: { id: true } }),
            prisma.timeSlotBlock.findUnique({ where: { id: item.id }, select: { id: true } }),
        ]);
        if (dayOff) await prisma.barberDayOff.delete({ where: { id: item.id } });
        else if (override) await prisma.barberDayOverride.delete({ where: { id: item.id } });
        else if (block) await prisma.timeSlotBlock.delete({ where: { id: item.id } });
        else return { error: "Nie znaleziono wyjątku." };

        await recordAuditLog({ userId: admin.id, action: "SCHEDULE_EXCEPTION_DELETED", entity: "ScheduleException", entityId: item.id, oldValues: item });
        revalidateScheduleViews();
        return { success: true };
    } catch (error) {
        console.error("Błąd usuwania wyjątku:", error);
        return { error: "Nie udało się usunąć wyjątku." };
    }
}

/** "Przenieś do…": ta sama data i godzina, inny barber – przez kanoniczny reschedule (blokada barber-day, walidacja, powiadomienie). */
export async function reassignReservationAction(reservationId: string, targetBarberId: string) {
    await assertPermission("MANAGE_SCHEDULES");
    const reservation = await prisma.reservation.findUnique({
        where: { id: reservationId },
        select: { startTime: true },
    });
    if (!reservation) return { error: "Nie znaleziono wizyty." };

    const res = await rescheduleAppointmentAction({
        reservationId,
        newBarberId: targetBarberId,
        newDateStr: toWarsawDayKey(reservation.startTime),
        newTimeStr: minutesToTimeString(getMinutesFromDate(reservation.startTime)),
        reason: "Zmiana barbera z powodu wyjątku w grafiku",
    });
    if ("error" in res && res.error) return { error: res.error };
    revalidateScheduleViews();
    return { success: true };
}

/**
 * "Powiadom": propozycja dla klienta – link do samodzielnej zmiany terminu albo odwołania ze zwrotem (bez kar).
 * E-mail (gdy klient ma adres) + powiadomienie w aplikacji. Link przestaje działać, gdy recepcja sama przepisze
 * lub odwoła wizytę (klient widzi wtedy aktualny termin).
 */
export async function notifyReservationClientAction(reservationId: string, reason?: string): Promise<{ error?: string; success?: boolean; channel?: "EMAIL" | "APP" }> {
    const admin = await assertPermission("MANAGE_SCHEDULES");
    return notifyClientWithChangeOffer({ reservationId, adminId: admin.id, reason: reason ?? null });
}

/**
 * "Powiel zmiany na kolejny tydzień": przenosi wyjątki dzienne (Inne godziny + Przerwy) z tygodnia zawierającego `dayKey`
 * na kolejny tydzień. Grafik stały jest tygodniowy z definicji – kopiowane są tylko wyjątki.
 * Nieobecności nie są kopiowane (zwykle jednorazowe).
 */
export async function copyWeekExceptionsAction(barberId: string, dayKey: string): Promise<{ error?: string; success?: boolean; copied?: number }> {
    const admin = await assertPermission("MANAGE_SCHEDULES");
    if (!DAY_KEY_RE.test(dayKey)) return { error: "Nieprawidłowa data." };
    const monday = weekStartDayKey(dayKey);
    const sunday = addDaysToDayKey(monday, 6);

    try {
        const [overrides, blocks] = await Promise.all([
            prisma.barberDayOverride.findMany({ where: { barberId, date: { gte: monday, lte: sunday } } }),
            prisma.timeSlotBlock.findMany({
                where: {
                    scope: "BARBER",
                    isActive: true,
                    isRecurring: false,
                    barberIds: { has: barberId },
                    startDate: { gte: monday, lte: sunday },
                },
            }),
        ]);
        const singleDayBlocks = blocks.filter((b) => b.startDate && (b.endDate ?? b.startDate) === b.startDate);

        await prisma.$transaction([
            ...overrides.map((o) => {
                const date = addDaysToDayKey(o.date, 7);
                return prisma.barberDayOverride.upsert({
                    where: { barberId_date: { barberId, date } },
                    update: { startMinute: o.startMinute, endMinute: o.endMinute, isWorking: o.isWorking },
                    create: { barberId, date, startMinute: o.startMinute, endMinute: o.endMinute, isWorking: o.isWorking },
                });
            }),
            ...singleDayBlocks.map((b) => {
                const date = addDaysToDayKey(b.startDate!, 7);
                return prisma.timeSlotBlock.create({
                    data: {
                        title: b.title,
                        category: b.category,
                        scope: "BARBER",
                        barberIds: [barberId],
                        startDate: date,
                        endDate: date,
                        startMinute: b.startMinute,
                        endMinute: b.endMinute,
                        isAllDay: b.isAllDay,
                        isRecurring: false,
                        daysOfWeek: [],
                        reason: b.reason,
                        isActive: true,
                    },
                });
            }),
        ]);

        const copied = overrides.length + singleDayBlocks.length;
        await recordAuditLog({
            userId: admin.id,
            action: "SCHEDULE_WEEK_COPIED",
            entity: "Barber",
            entityId: barberId,
            newValues: { fromWeek: monday, copied },
        });
        revalidateScheduleViews();
        return { success: true, copied };
    } catch (error) {
        console.error("Błąd kopiowania tygodnia:", error);
        return { error: "Nie udało się skopiować tygodnia." };
    }
}

function revalidateScheduleViews() {
    revalidatePath("/admin/staff");
    revalidatePath("/admin/calendar");
    revalidatePath("/reservations");
    revalidatePath("/staff/my-chair");
}
