"use server";

import { prisma } from "@/lib/prisma";
import { calculateTurnover } from "@/lib/finance/transactions";
import { getCurrentAuthUser, hasPermission } from "@/lib/auth/permissions";
import { getMinutesFromDate, minutesToTimeString } from "@/lib/time-utils";
import { toWarsawDayKey } from "@/lib/db/locks";
import { addDaysToDayKey, isoDayOfWeek, warsawDayBounds } from "@/lib/admin/warsaw-range";
import { computeCalendarTimeline, type CalendarTimeline } from "@/lib/calendar/timeline";
import {
    computeSalonAnalytics,
    type DashboardTimeRange,
    type SalonAnalyticsCore,
} from "@/lib/admin/salon-analytics";
import {
    buildBarberTimelines,
    computeTodayCounts,
    type TodayBarberTimeline,
    type TodayBoardReservationInput,
    type TodayCounts,
} from "@/lib/admin/today-board";

export type { DashboardTimeRange } from "@/lib/admin/salon-analytics";

export interface DashboardAttentionTarget {
    reservationId: string;
    label: string;
    /** Klient wizyty (link do karty klienta). */
    clientId?: string;
    /** Telefon klienta do wyświetlenia i link `tel:`. */
    phone?: { display: string; href: string } | null;
}

/** Telefon klienta do wyświetlenia i wybrania; brak przy pustym albo zastępczym numerze. */
function clientPhone(prefix: string | null | undefined, body: string | null | undefined): { display: string; href: string } | null {
    const digits = (body ?? "").replace(/\D/g, "");
    if (digits.length < 6 || /^0+$/.test(digits)) return null;
    const p = prefix?.trim() || "+48";
    return { display: `${p} ${digits.replace(/(\d{3})(?=\d)/g, "$1 ")}`, href: `tel:${p}${digits}` };
}

export type DashboardAttentionAction =
    | { kind: "checkout"; label: string }
    | { kind: "link"; href: string; label: string };

export interface DashboardAttentionItem {
    id: string;
    type: "UNSETTLED_VISIT" | "NO_SHOW_RISK";
    severity: "danger" | "warning" | "info";
    title: string;
    description: string;
    count: number;
    action: DashboardAttentionAction;
    targets?: DashboardAttentionTarget[];
}

export interface DashboardPermissions {
    canViewFinances: boolean;
    canManageAppointments: boolean;
    canViewCalendar: boolean;
}

export interface AdminDashboardToday {
    date: string;
    nowTime: string;
    nowMinute: number;
    timeline: CalendarTimeline;
    barbers: TodayBarberTimeline[];
    counts: TodayCounts;
    occupancyPercent: number;
}

export interface AdminDashboardData extends SalonAnalyticsCore {
    range: DashboardTimeRange;
    permissions: DashboardPermissions;
    today: AdminDashboardToday;
    attentionItems: DashboardAttentionItem[];
    revenueBenchmark: { average: number; weeks: number; deltaPercent: number | null } | null;
}

const MAX_ATTENTION_TARGETS = 6;

function shortClientName(fullName: string | null | undefined): string {
    if (!fullName) return "Klient";
    const [first, ...rest] = fullName.trim().split(/\s+/);
    const last = rest.at(-1);
    return last ? `${first} ${last.charAt(0)}.` : first;
}

/**
 * Tablica operacyjna "Dziś" dla /admin. Wymaga VIEW_SALON_CALENDAR (bez niego rzuca błąd).
 * Zakres KPI ograniczony do "Dziś" / "Ten tydzień" – długie okresy i rankingi są w /admin/reports (zakładka Analityka).
 *
 * Kolejność zapytań (istotna dla testów): 1–5 `computeSalonAnalytics`, 6. dzisiejsze rezerwacje,
 * 7. aktywni barberzy z grafikiem/nadpisaniem/urlopem na dziś, 8. historia no-show.
 */
export async function getAdminDashboardData(filter: { range: DashboardTimeRange }): Promise<AdminDashboardData> {
    const authUser = await getCurrentAuthUser();
    if (!authUser || (authUser.role !== "ADMIN" && authUser.role !== "STAFF")) {
        throw new Error("Brak dostępu do pulpitu.");
    }

    const permissions: DashboardPermissions = {
        canViewFinances: hasPermission(authUser, "VIEW_FINANCES"),
        canManageAppointments: hasPermission(authUser, "MANAGE_APPOINTMENTS"),
        canViewCalendar: hasPermission(authUser, "VIEW_SALON_CALENDAR"),
    };
    if (!permissions.canViewCalendar) throw new Error("Brak dostępu do pulpitu.");

    const range: DashboardTimeRange = filter.range === "week" ? "week" : "today";
    const now = new Date();
    const todayKey = toWarsawDayKey(now);
    const dayOfWeek = isoDayOfWeek(todayKey);
    const nowMinute = getMinutesFromDate(now);
    const { start: dayStart, end: dayEnd } = warsawDayBounds(todayKey);

    const [analytics, todayReservations, barbers] = await Promise.all([
        computeSalonAnalytics({ range }, { canViewFinances: permissions.canViewFinances, includeRankings: false, now }),
        prisma.reservation.findMany({
            where: { startTime: { gte: dayStart, lt: dayEnd } },
            include: {
                user: { select: { fullName: true, phonePrefix: true, phoneBody: true } },
                services: { include: { service: { select: { name: true } } } },
            },
            orderBy: { startTime: "asc" },
        }),
        prisma.barber.findMany({
            where: { isActive: true },
            select: {
                id: true,
                name: true,
                imageUrl: true,
                breakStartMinute: true,
                breakEndMinute: true,
                schedules: {
                    where: { dayOfWeek },
                    select: {
                        startMinute: true,
                        endMinute: true,
                        isWorking: true,
                        breaks: { select: { startMinute: true, endMinute: true } },
                    },
                },
                dayOverrides: {
                    where: { date: todayKey },
                    select: { startMinute: true, endMinute: true, isWorking: true },
                },
                daysOff: {
                    where: { isAllDay: true, startDate: { lt: dayEnd }, endDate: { gte: dayStart } },
                    select: { id: true },
                },
            },
            orderBy: { name: "asc" },
        }),
    ]);

    const reservationInputs: TodayBoardReservationInput[] = todayReservations.map((r) => {
        const startMinute = getMinutesFromDate(r.startTime);
        const rawEnd = getMinutesFromDate(r.endTime);
        return {
            id: r.id,
            barberId: r.barberId,
            startMinute,
            endMinute: rawEnd > startMinute ? rawEnd : startMinute + 15,
            status: r.status,
            paymentStatus: r.paymentStatus ?? null,
            clientName: r.user?.fullName || "Klient",
            serviceName:
                r.services.length > 1
                    ? `${r.services[0].service.name} +${r.services.length - 1}`
                    : r.services[0]?.service.name || "Usługa",
        };
    });

    const timelines = buildBarberTimelines({
        barbers: barbers.map((b) => ({
            id: b.id,
            name: b.name,
            imageUrl: b.imageUrl || null,
            breakStartMinute: b.breakStartMinute,
            breakEndMinute: b.breakEndMinute,
            schedule: b.schedules[0] ?? null,
            override: b.dayOverrides[0] ?? null,
            isDayOff: b.daysOff.length > 0,
        })),
        reservations: reservationInputs,
        nowMinute,
        dayOfWeek,
    });

    const timeline = computeCalendarTimeline({
        workingWindows: timelines
            .filter((t) => t.isWorking && t.workStartMinute != null && t.workEndMinute != null)
            .map((t) => ({ startMinute: t.workStartMinute!, endMinute: t.workEndMinute! })),
        appointmentWindows: reservationInputs
            .filter((r) => r.status !== "CANCELLED")
            .map((r) => ({ startMinute: r.startMinute, endMinute: r.endMinute })),
    });

    const working = timelines.filter((t) => t.isWorking);
    const occupancyPercent =
        working.length > 0
            ? Math.round(working.reduce((acc, t) => acc + t.utilizationPercent, 0) / working.length)
            : 0;

    const counts = computeTodayCounts(reservationInputs, nowMinute);

    const barberNameById = new Map(barbers.map((b) => [b.id, b.name]));
    const attentionItems: DashboardAttentionItem[] = [];

    const unsettled = reservationInputs.filter(
        (r) => (r.status === "CONFIRMED" || r.status === "IN_PROGRESS") && r.endMinute <= nowMinute
    );
    if (unsettled.length > 0) {
        attentionItems.push({
            id: "unsettled-visits",
            type: "UNSETTLED_VISIT",
            severity: "warning",
            title: `Wizyty do rozliczenia (${unsettled.length})`,
            description: permissions.canManageAppointments
                ? "Czas wizyty minął, a rachunek nie przeszedł przez kasę."
                : "Czas wizyty minął, a rachunek nie przeszedł przez kasę. Rozlicza recepcja.",
            count: unsettled.length,
            action: permissions.canManageAppointments
                ? { kind: "checkout", label: "Rozlicz" }
                : { kind: "link", href: "/admin/calendar", label: "Kalendarz" },
            targets: unsettled.slice(0, MAX_ATTENTION_TARGETS).map((r) => ({
                reservationId: r.id,
                label: `${minutesToTimeString(r.startMinute)} · ${shortClientName(r.clientName)} · ${
                    barberNameById.get(r.barberId) ?? "–"
                }`,
            })),
        });
    }

    const upcomingWithUser = todayReservations.filter(
        (r) => r.status === "CONFIRMED" && r.startTime > now && r.userId
    );
    if (upcomingWithUser.length > 0) {
        const risky = await prisma.reservation.groupBy({
            by: ["userId"],
            where: { userId: { in: upcomingWithUser.map((r) => r.userId) }, status: "NO_SHOW" },
            _count: { id: true },
        });
        const riskyIds = new Set(risky.map((g) => g.userId));
        const riskyVisits = upcomingWithUser.filter((r) => riskyIds.has(r.userId));
        if (riskyVisits.length > 0) {
            attentionItems.push({
                id: "no-show-risk",
                type: "NO_SHOW_RISK",
                severity: "danger",
                title: `Ryzyko no-show (${riskyVisits.length})`,
                description: "Klienci z dzisiejszą wizytą, którzy wcześniej nie przyszli.",
                count: riskyVisits.length,
                action: { kind: "link", href: "/admin/calendar", label: "Kalendarz" },
                targets: riskyVisits.slice(0, MAX_ATTENTION_TARGETS).map((r) => ({
                    reservationId: r.id,
                    label: `${minutesToTimeString(getMinutesFromDate(r.startTime))} · ${shortClientName(r.user?.fullName)}`,
                    clientId: r.userId ?? undefined,
                    phone: clientPhone(r.user?.phonePrefix, r.user?.phoneBody),
                })),
            });
        }
    }

    let revenueBenchmark: AdminDashboardData["revenueBenchmark"] = null;
    if (permissions.canViewFinances && range === "today") {
        const windows = [1, 2, 3, 4].map((w) => {
            const start = warsawDayBounds(addDaysToDayKey(todayKey, -7 * w)).start;
            return { start, end: new Date(start.getTime() + nowMinute * 60_000) };
        });
        const rows = await prisma.transaction.findMany({
            where: { OR: windows.map((w) => ({ createdAt: { gte: w.start, lt: w.end } })) },
            select: { id: true, totalAmount: true, tipAmount: true, type: true, reservationId: true, createdAt: true, refundOf: { select: { type: true } } },
        });
        const totals = windows.map((w) =>
            calculateTurnover(
                rows.filter((r) => r.createdAt >= w.start && r.createdAt < w.end),
                [] as never
            ).totalRevenue
        );
        const average = Math.round((totals.reduce((a, b) => a + b, 0) / totals.length) * 100) / 100;
        revenueBenchmark = {
            average,
            weeks: totals.length,
            deltaPercent: average > 0 ? Math.round(((analytics.kpi.totalRevenue - average) / average) * 100) : null,
        };
    }

    return {
        ...analytics,
        revenueBenchmark,
        range,
        permissions,
        today: {
            date: todayKey,
            nowTime: minutesToTimeString(nowMinute),
            nowMinute,
            timeline,
            barbers: timelines,
            counts,
            occupancyPercent,
        },
        attentionItems,
    };
}
