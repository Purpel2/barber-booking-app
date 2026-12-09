"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { acquireBarberDayLock, toWarsawDayKey } from "@/lib/db/locks";
import { warsawRangeBounds } from "@/lib/admin/warsaw-range";
import { getMinutesFromDate } from "@/lib/time-utils";
import { getSalonOpeningHours } from "@/lib/settings/opening-hours";
import type { OpeningHour } from "@/lib/settings/opening-hours-shared";
import { getActiveReservationBlockCondition } from "@/lib/reservations/pending-expiration";
import { parseShiftBreaks, validateShiftBreaks, type ShiftBreak } from "@/lib/staff/shift-breaks";
import { notifyClientWithChangeOffer } from "@/lib/reservations/notify-change-offer";
import { notifyBarberScheduleChange } from "@/lib/staff/notify-staff";
import {
    addDays,
    cellFromOverride,
    cellKey,
    collisionReason,
    diffMonthPlan,
    effectiveDay,
    extendToFit,
    isMonthKey,
    isoDow,
    monthChecksum,
    monthDays,
    splitKey,
    weeklyFallback,
    type PlanCell,
    type PlanCollision,
    type PlanReservation,
    type WeeklyDay,
} from "@/lib/staff/month-plan";

export interface ShiftTemplateItem {
    id: string;
    name: string;
    shortLabel: string;
    startMinute: number;
    endMinute: number;
    breaks: ShiftBreak[];
    color: string;
}

export interface MonthPlanData {
    month: string;
    checksum: string;
    barbers: { id: string; name: string; imageUrl: string | null }[];
    weekly: Record<string, Record<number, WeeklyDay>>;
    cells: Record<string, PlanCell>;
    dayOff: Record<string, string>;
    reservations: PlanReservation[];
    opening: OpeningHour[];
    templates: ShiftTemplateItem[];
    today: string;
}

const ACTIVE = ["CONFIRMED", "PENDING_PAYMENT", "IN_PROGRESS"] as const;

function toTemplate(t: { id: string; name: string; shortLabel: string; startMinute: number; endMinute: number; breaks: unknown; color: string }): ShiftTemplateItem {
    return { id: t.id, name: t.name, shortLabel: t.shortLabel, startMinute: t.startMinute, endMinute: t.endMinute, breaks: parseShiftBreaks(t.breaks) ?? [], color: t.color };
}

async function loadMonth(month: string, db: Prisma.TransactionClient | typeof prisma = prisma) {
    const days = monthDays(month);
    const first = days[0].date;
    const last = days[days.length - 1].date;
    const from = addDays(first, -35);
    const { start, end } = warsawRangeBounds(first, last);
    const [barbers, schedules, overrides, dayOffs, reservations] = await Promise.all([
        db.barber.findMany({ where: { isActive: true }, select: { id: true, name: true, imageUrl: true }, orderBy: { name: "asc" } }),
        db.barberSchedule.findMany({ include: { breaks: { orderBy: { startMinute: "asc" } } } }),
        db.barberDayOverride.findMany({ where: { date: { gte: from, lte: last } } }),
        db.barberDayOff.findMany({ where: { isAllDay: true, startDate: { lt: end }, endDate: { gte: start } }, select: { barberId: true, startDate: true, endDate: true, reason: true } }),
        db.reservation.findMany({
            where: { startTime: { gte: start, lt: end }, ...getActiveReservationBlockCondition(), status: { in: [...ACTIVE] } },
            select: { id: true, barberId: true, startTime: true, user: { select: { fullName: true } }, services: { select: { duration: true } } },
            orderBy: { startTime: "asc" },
        }),
    ]);

    const weekly: Record<string, Record<number, WeeklyDay>> = {};
    for (const b of barbers) {
        weekly[b.id] = {};
        for (let dow = 1; dow <= 7; dow++) {
            const s = schedules.find((x) => x.barberId === b.id && x.dayOfWeek === dow);
            weekly[b.id][dow] = s
                ? { isWorking: s.isWorking, startMinute: s.startMinute, endMinute: s.endMinute, breaks: s.breaks.map((x) => ({ startMinute: x.startMinute, endMinute: x.endMinute, name: x.name })) }
                : weeklyFallback(dow);
        }
    }
    const weeklyFor = (key: string) => {
        const { barberId, date } = splitKey(key);
        return weekly[barberId]?.[isoDow(date)] ?? weeklyFallback(isoDow(date));
    };

    const cells: Record<string, PlanCell> = {};
    for (const o of overrides) {
        if (!weekly[o.barberId]) continue;
        const k = cellKey(o.barberId, o.date);
        cells[k] = cellFromOverride(o, weeklyFor(k));
    }

    const dayOff: Record<string, string> = {};
    for (const d of dayOffs) {
        for (const day of days) {
            const { start: ds, end: de } = warsawRangeBounds(day.date, day.date);
            if (d.startDate < de && d.endDate >= ds) dayOff[cellKey(d.barberId, day.date)] = d.reason || "Urlop";
        }
    }

    const monthOverrides = overrides.filter((o) => o.date >= first && o.date <= last);
    return {
        days,
        first,
        last,
        barbers,
        weekly,
        weeklyFor,
        cells,
        dayOff,
        checksum: monthChecksum(monthOverrides),
        reservations: reservations.map((r) => {
            const startMinute = getMinutesFromDate(r.startTime);
            return {
                id: r.id,
                barberId: r.barberId,
                date: toWarsawDayKey(r.startTime),
                startMinute,
                endMinute: startMinute + (r.services.reduce((a, s) => a + (s.duration || 0), 0) || 30),
                clientName: r.user.fullName || "Klient",
            };
        }),
    };
}

/** Dane grafiku miesiąca: barberzy, ich grafiki i wyjątki w miesiącu, godziny otwarcia i aktywne szablony zmian. */
export async function getMonthPlanAction(month: string): Promise<MonthPlanData | { error: string }> {
    await assertPermission("MANAGE_SCHEDULES");
    if (!isMonthKey(month)) return { error: "Nieprawidłowy miesiąc." };
    const [m, opening, templates] = await Promise.all([
        loadMonth(month),
        getSalonOpeningHours(),
        prisma.shiftTemplate.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    ]);
    return {
        month,
        checksum: m.checksum,
        barbers: m.barbers,
        weekly: m.weekly,
        cells: m.cells,
        dayOff: m.dayOff,
        reservations: m.reservations,
        opening,
        templates: templates.map(toTemplate),
        today: toWarsawDayKey(new Date()),
    };
}

export type CollisionResolution = "KEEP" | "NOTIFY";

export type SaveMonthPlanResult =
    | { success: true; checksum: string; saved: number; notified: number; notifyErrors: string[] }
    | { success: false; code: "CONFLICT"; error: string }
    | { success: false; code: "COLLISIONS"; error: string; collisions: PlanCollision[] }
    | { success: false; code: "INVALID"; error: string };

/**
 * Zapis planu. `plan` – wyłącznie komórki zmienione w tablicy. `resolutions` – decyzje dla wizyt w kolizji:
 * KEEP = zmiana wydłużona tak, by wizyta się zmieściła; NOTIFY = klient dostaje link do zmiany terminu / zwrotu.
 */
export async function saveMonthPlanAction(input: {
    month: string;
    checksum: string;
    plan: Record<string, PlanCell>;
    resolutions?: Record<string, CollisionResolution>;
}): Promise<SaveMonthPlanResult> {
    const admin = await assertPermission("MANAGE_SCHEDULES");
    if (!isMonthKey(input.month)) return { success: false, code: "INVALID", error: "Nieprawidłowy miesiąc." };
    const today = toWarsawDayKey(new Date());
    const resolutions = input.resolutions ?? {};

    for (const [key, cell] of Object.entries(input.plan)) {
        const { date } = splitKey(key);
        if (!date.startsWith(input.month)) return { success: false, code: "INVALID", error: "Plan zawiera dni spoza miesiąca." };
        if (date < today) return { success: false, code: "INVALID", error: "Minionych dni nie można zmieniać." };
        if (cell.kind === "SHIFT") {
            if (!(cell.startMinute >= 0 && cell.endMinute <= 1440 && cell.endMinute > cell.startMinute)) return { success: false, code: "INVALID", error: `Nieprawidłowe godziny zmiany (${date}).` };
            const err = validateShiftBreaks(cell.breaks, cell.startMinute, cell.endMinute);
            if (err) return { success: false, code: "INVALID", error: `${date}: ${err}` };
        }
    }

    const opening = await getSalonOpeningHours();
    let toNotify: string[] = [];
    let saved = 0;
    let changedBarbers: string[] = [];
    let newChecksum = "";

    try {
        const outcome = await prisma.$transaction(
            async (tx) => {
                for (const key of Object.keys(input.plan).sort()) {
                    const { barberId, date } = splitKey(key);
                    await acquireBarberDayLock(tx, barberId, date);
                }
                const m = await loadMonth(input.month, tx);
                if (m.checksum !== input.checksum) {
                    return { success: false as const, code: "CONFLICT" as const, error: "Grafik tego miesiąca zmienił się w międzyczasie (wyjątek z innego miejsca). Odśwież tablicę – Twój szkic zostanie zachowany." };
                }

                const plan: Record<string, PlanCell> = {};
                for (const [key, cell] of Object.entries(input.plan)) {
                    const { barberId } = splitKey(key);
                    if (!m.weekly[barberId]) return { success: false as const, code: "INVALID" as const, error: "Plan zawiera nieaktywnego barbera." };
                    if (m.dayOff[key]) continue;
                    plan[key] = cell;
                }

                const { changedKeys } = diffMonthPlan({ current: m.cells, plan, weeklyFor: m.weeklyFor });
                const collisions: PlanCollision[] = [];
                for (const key of changedKeys) {
                    const { barberId, date } = splitKey(key);
                    const day = effectiveDay(plan[key], m.weeklyFor(key), opening, isoDow(date));
                    const keep: PlanReservation[] = [];
                    for (const r of m.reservations.filter((x) => x.barberId === barberId && x.date === date)) {
                        const reason = collisionReason(day, r);
                        if (!reason) continue;
                        const decision = resolutions[r.id];
                        if (decision === "KEEP") keep.push(r);
                        else if (decision === "NOTIFY") toNotify.push(r.id);
                        else collisions.push({ ...r, reason });
                    }
                    if (keep.length) plan[key] = extendToFit(day, keep, plan[key].kind === "SHIFT" ? plan[key].templateId : null);
                }
                if (collisions.length) {
                    return { success: false as const, code: "COLLISIONS" as const, error: `${collisions.length} wizyt poza nowym grafikiem – zdecyduj, co z nimi zrobić.`, collisions };
                }

                const diff = diffMonthPlan({ current: m.cells, plan, weeklyFor: m.weeklyFor });
                for (const d of diff.deletes) await tx.barberDayOverride.deleteMany({ where: { barberId: d.barberId, date: d.date } });
                if (diff.writes.length) {
                    await tx.barberDayOverride.deleteMany({ where: { OR: diff.writes.map((w) => ({ barberId: w.barberId, date: w.date })) } });
                    await tx.barberDayOverride.createMany({
                        data: diff.writes.map((w) => ({
                            barberId: w.barberId,
                            date: w.date,
                            isWorking: w.isWorking,
                            startMinute: w.startMinute,
                            endMinute: w.endMinute,
                            breaks: w.breaks as unknown as Prisma.InputJsonValue,
                            templateId: w.templateId,
                        })),
                    });
                }
                saved = diff.writes.length + diff.deletes.length;
                changedBarbers = [...new Set([...diff.writes, ...diff.deletes].map((c) => c.barberId))];
                await recordAuditLog({
                    tx,
                    userId: admin.id,
                    action: "SCHEDULE_MONTH_PLAN_SAVED",
                    entity: "BarberDayOverride",
                    entityId: input.month,
                    newValues: {
                        month: input.month,
                        written: diff.writes.map((w) => `${w.barberId}|${w.date}|${w.isWorking ? `${w.startMinute}-${w.endMinute}` : "OFF"}`),
                        removed: diff.deletes.map((d) => `${d.barberId}|${d.date}`),
                        kept: Object.entries(resolutions).filter(([, v]) => v === "KEEP").map(([id]) => id),
                        notified: toNotify,
                    },
                });
                const after = await tx.barberDayOverride.findMany({ where: { date: { gte: m.first, lte: m.last } } });
                newChecksum = monthChecksum(after);
                return null;
            },
            { timeout: 20_000 }
        );
        if (outcome) {
            toNotify = [];
            return outcome;
        }
    } catch (err) {
        console.error("Błąd zapisu grafiku miesiąca:", err);
        return { success: false, code: "INVALID", error: "Nie udało się zapisać grafiku." };
    }

    const notifyErrors: string[] = [];
    let notified = 0;
    for (const id of [...new Set(toNotify)]) {
        const res = await notifyClientWithChangeOffer({ reservationId: id, adminId: admin.id, reason: "Salon zmienił grafik i Twój barber nie przyjmie Cię o tej godzinie" });
        if (res.success) notified++;
        else if (res.error) notifyErrors.push(res.error);
    }

    revalidatePath("/admin/staff");
    revalidatePath("/admin/calendar");
    revalidatePath("/reservations");
    const monthLabel = new Intl.DateTimeFormat("pl-PL", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${input.month}-01T12:00:00Z`));
    for (const barberId of changedBarbers) {
        await notifyBarberScheduleChange(barberId, admin.id, "Zmiana w Twoim grafiku", `Salon zaktualizował Twój grafik na ${monthLabel}.`);
    }
    return { success: true, checksum: newChecksum, saved, notified, notifyErrors };
}

/** Szablony zmian (lista + zapis). Usunięcie = archiwizacja (dni zapisane z szablonu zachowują godziny). */
export async function saveShiftTemplateAction(input: { id?: string; name: string; shortLabel: string; startMinute: number; endMinute: number; breaks: ShiftBreak[]; color: string }): Promise<{ success?: boolean; error?: string; template?: ShiftTemplateItem }> {
    const admin = await assertPermission("MANAGE_SCHEDULES");
    const name = input.name.trim().slice(0, 40);
    const shortLabel = input.shortLabel.trim().slice(0, 3);
    if (name.length < 2 || !shortLabel) return { error: "Podaj nazwę i skrót (1–3 znaki)." };
    if (!(input.startMinute >= 0 && input.endMinute <= 1440 && input.endMinute > input.startMinute)) return { error: "Nieprawidłowe godziny." };
    const breaks = [...input.breaks].sort((a, b) => a.startMinute - b.startMinute);
    const err = validateShiftBreaks(breaks, input.startMinute, input.endMinute);
    if (err) return { error: err };
    const color = /^#[0-9a-f]{6}$/i.test(input.color) ? input.color.toLowerCase() : "#e9c176";
    const data = { name, shortLabel, startMinute: input.startMinute, endMinute: input.endMinute, breaks: breaks as unknown as Prisma.InputJsonValue, color };
    const t = input.id ? await prisma.shiftTemplate.update({ where: { id: input.id }, data }) : await prisma.shiftTemplate.create({ data: { ...data, sortOrder: 100 } });
    await recordAuditLog({ userId: admin.id, action: input.id ? "SCHEDULE_SHIFT_TEMPLATE_UPDATED" : "SCHEDULE_SHIFT_TEMPLATE_CREATED", entity: "ShiftTemplate", entityId: t.id, newValues: { name, startMinute: t.startMinute, endMinute: t.endMinute } });
    revalidatePath("/admin/staff");
    return { success: true, template: toTemplate(t) };
}

/** Archiwizuje szablon zmiany (znika z wyboru, istniejące wpisy zostają). */
export async function archiveShiftTemplateAction(id: string): Promise<{ success?: boolean; error?: string }> {
    const admin = await assertPermission("MANAGE_SCHEDULES");
    await prisma.shiftTemplate.update({ where: { id }, data: { isActive: false } });
    await recordAuditLog({ userId: admin.id, action: "SCHEDULE_SHIFT_TEMPLATE_ARCHIVED", entity: "ShiftTemplate", entityId: id });
    revalidatePath("/admin/staff");
    return { success: true };
}
