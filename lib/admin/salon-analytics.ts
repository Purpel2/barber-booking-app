import { prisma } from "@/lib/prisma";
import { calculateTurnover } from "@/lib/finance/transactions";
import { toWarsawDayKey } from "@/lib/db/locks";
import {
    addDaysToDayKey,
    monthStartDayKey,
    warsawRangeBounds,
    weekStartDayKey,
    formatWarsawTime,
} from "@/lib/admin/warsaw-range";

export type AnalyticsTimeRange = "today" | "week" | "month" | "quarter" | "year" | "all" | "custom";
export type DashboardTimeRange = Extract<AnalyticsTimeRange, "today" | "week">;

export interface AnalyticsFilter {
    range: AnalyticsTimeRange;
    from?: string;
    to?: string;
}

export interface KpiMetricWithDelta {
    value: number;
    formattedValue?: string;
    deltaPercent: number;
    comparisonLabel?: string | null;
    isPositive: boolean;
    sparkline: number[];
    isRestricted?: boolean;
}

export interface SalonKpi {
    totalRevenue: number;
    serviceRevenue: number;
    productRevenue: number;
    membershipRevenue: number;
    tipRevenue: number;
    totalAppointments: number;
    completedAppointments: number;
    noShowAppointments: number;
    noShowRate: number;
    averageTicket: number;
    activeClientsCount: number;
    activeSubscriptionsCount: number;
    metrics: {
        revenue: KpiMetricWithDelta;
        appointments: KpiMetricWithDelta;
        clients: KpiMetricWithDelta;
        averageTicket: KpiMetricWithDelta;
        noShowRate: KpiMetricWithDelta;
    };
}

export interface RecentTransactionRow {
    id: string;
    number: string;
    createdAt: string;
    totalAmount: number;
    type: string;
    paymentMethod: string;
    paymentType?: string | null;
    customerName: string;
    customerAvatarUrl?: string | null;
}

export interface TopServiceRow {
    name: string;
    count: number;
    revenue: number;
}

export interface BarberPerformanceRow {
    barberId: string;
    name: string;
    appointmentsCount: number;
    revenue: number;
    imageUrl?: string | null;
}

export interface ChartPoint {
    label: string;
    revenue: number;
    appointments: number;
}

export interface AnalyticsPeriod {
    label: string;
    from: string;
    to: string;
}

export interface SalonAnalyticsCore {
    period: AnalyticsPeriod;
    canViewFinances: boolean;
    kpi: SalonKpi;
    recentTransactions: RecentTransactionRow[];
    chartData: ChartPoint[];
}

export interface SalonAnalytics extends SalonAnalyticsCore {
    topServices: TopServiceRow[];
    barberPerformance: BarberPerformanceRow[];
}

type ChartBucket = "hour" | "day" | "month";

interface ResolvedRange {
    from: Date;
    to: Date;
    prevFrom: Date;
    prevTo: Date;
    label: string;
    bucket: ChartBucket;
}

const ALL_TIME_START = "2024-01-01";

const PREV_NAME: Record<string, string> = {
    today: "wczoraj",
    week: "poprzedni tydzień",
    month: "poprzedni miesiąc",
    quarter: "poprzednie 3 miesiące",
    year: "poprzedni rok",
    custom: "poprzedni okres tej samej długości",
};
const warsawShort = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const warsawTime = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" });

export interface ComparisonWindow {
    prevToDate: Date;
    partial: boolean;
    realizedLabel: string | null;
    scheduledLabel: string | null;
}

/**
 * Okres porównawczy analityki. Obrót bieżącego okresu liczy się „do teraz”, więc poprzedni okres jest ucinany w tym samym miejscu
 * (np. dziś do 11:00 i wczoraj do 11:00). Wizyty to grafik (także przyszłe), więc porównywany jest cały okres z całym poprzednim.
 * „Cała historia” nie ma okresu odniesienia.
 */
export function resolveComparisonWindow(filter: AnalyticsFilter, range: { from: Date; to: Date; prevFrom: Date; prevTo: Date }, now: Date = new Date()): ComparisonWindow {
    if (filter.range === "all") return { prevToDate: range.prevTo, partial: false, realizedLabel: null, scheduledLabel: null };
    const partial = now.getTime() > range.from.getTime() && now.getTime() < range.to.getTime();
    const elapsed = now.getTime() - range.from.getTime();
    const prevToDate = partial ? new Date(Math.min(range.prevFrom.getTime() + elapsed, range.prevTo.getTime())) : range.prevTo;
    const name = PREV_NAME[filter.range] ?? PREV_NAME.custom;
    const cut = filter.range === "today" ? warsawTime.format(prevToDate) : warsawShort.format(prevToDate);
    return {
        prevToDate,
        partial,
        realizedLabel: partial ? `vs ${name} do ${cut}` : `vs ${name}`,
        scheduledLabel: partial ? `vs cały ${name === "wczoraj" ? "wczorajszy dzień" : name}` : `vs ${name}`,
    };
}

/** Przedziały [from, to) w strefie Warszawy wraz z analogicznym okresem poprzednim. */
export function resolveAnalyticsRange(filter: AnalyticsFilter, now: Date = new Date()): ResolvedRange {
    const today = toWarsawDayKey(now);

    const range = (fromKey: string, toKeyInclusive: string, prevFromKey: string, prevToKeyInclusive: string) => {
        const cur = warsawRangeBounds(fromKey, toKeyInclusive);
        const prev = warsawRangeBounds(prevFromKey, prevToKeyInclusive);
        return { from: cur.start, to: cur.end, prevFrom: prev.start, prevTo: prev.end };
    };

    switch (filter.range) {
        case "today":
            return {
                ...range(today, today, addDaysToDayKey(today, -1), addDaysToDayKey(today, -1)),
                label: "Dziś",
                bucket: "hour",
            };
        case "week": {
            const monday = weekStartDayKey(today);
            return {
                ...range(monday, addDaysToDayKey(monday, 6), addDaysToDayKey(monday, -7), addDaysToDayKey(monday, -1)),
                label: "Ten tydzień",
                bucket: "day",
            };
        }
        case "quarter": {
            const from = monthStartDayKey(today, -2);
            const to = addDaysToDayKey(monthStartDayKey(today, 1), -1);
            return {
                ...range(from, to, monthStartDayKey(today, -5), addDaysToDayKey(from, -1)),
                label: "Ostatnie 3 miesiące",
                bucket: "month",
            };
        }
        case "year": {
            const year = Number(today.slice(0, 4));
            return {
                ...range(`${year}-01-01`, `${year}-12-31`, `${year - 1}-01-01`, `${year - 1}-12-31`),
                label: "Bieżący rok",
                bucket: "month",
            };
        }
        case "all":
            return {
                ...range(ALL_TIME_START, today, ALL_TIME_START, today),
                label: "Cała historia",
                bucket: "month",
            };
        case "custom": {
            if (filter.from && filter.to && filter.from <= filter.to) {
                const days =
                    Math.round(
                        (new Date(`${filter.to}T12:00:00Z`).getTime() - new Date(`${filter.from}T12:00:00Z`).getTime()) /
                            86_400_000
                    ) + 1;
                return {
                    ...range(
                        filter.from,
                        filter.to,
                        addDaysToDayKey(filter.from, -days),
                        addDaysToDayKey(filter.from, -1)
                    ),
                    label: `${filter.from} – ${filter.to}`,
                    bucket: days <= 1 ? "hour" : days <= 62 ? "day" : "month",
                };
            }
            return resolveAnalyticsRange({ range: "month" }, now);
        }
        case "month":
        default: {
            const from = monthStartDayKey(today);
            const to = addDaysToDayKey(monthStartDayKey(today, 1), -1);
            return {
                ...range(from, to, monthStartDayKey(today, -1), addDaysToDayKey(from, -1)),
                label: "Bieżący miesiąc",
                bucket: "day",
            };
        }
    }
}

/** Zmiana procentowa (1 miejsce po przecinku); 100% gdy poprzednio 0. */
export function calculateDelta(current: number, prev: number): number {
    if (prev === 0) {
        return current > 0 ? 100 : 0;
    }
    return Math.round(((current - prev) / prev) * 1000) / 10;
}

/** Dzieli okres na `segments` kubełków i sumuje wartości do minisparkline. */
export function generateSparklinePoints(
    items: { date: Date; value: number }[],
    from: Date,
    to: Date,
    segments = 8
): number[] {
    const startTime = from.getTime();
    const endTime = to.getTime();
    const step = Math.max(1, endTime - startTime) / segments;
    const buckets = new Array<number>(segments).fill(0);

    for (const item of items) {
        const t = item.date.getTime();
        if (t >= startTime && t < endTime) {
            const index = Math.min(segments - 1, Math.max(0, Math.floor((t - startTime) / step)));
            buckets[index] += item.value;
        }
    }
    return buckets;
}

const dayMonthFormatter = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit" });
const monthYearFormatter = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", month: "2-digit", year: "numeric" });

function chartBucketKey(date: Date, bucket: ChartBucket): { key: string; label: string } {
    const dayKey = toWarsawDayKey(date);
    if (bucket === "hour") {
        const hour = formatWarsawTime(date).slice(0, 2);
        return { key: `${dayKey}T${hour}`, label: `${hour}:00` };
    }
    if (bucket === "month") {
        return { key: dayKey.slice(0, 7), label: monthYearFormatter.format(date) };
    }
    return { key: dayKey, label: dayMonthFormatter.format(date) };
}

const isBooked = (status: string) => status === "CONFIRMED" || status === "IN_PROGRESS" || status === "COMPLETED";
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Liczy analitykę dla zadanego okresu. Zapytania (stała kolejność, istotna dla testów):
 * 1. rezerwacje okresu, 2. rezerwacje okresu poprzedniego, 3. transakcje okresu,
 * 4. transakcje okresu poprzedniego, 5. liczba aktywnych subskrypcji VIP.
 */
export async function computeSalonAnalytics(
    filter: AnalyticsFilter,
    options: { canViewFinances: boolean; includeRankings: boolean; now?: Date }
): Promise<SalonAnalytics> {
    const { canViewFinances, includeRankings } = options;
    const now = options.now ?? new Date();
    const { from, to, prevFrom, prevTo, label, bucket } = resolveAnalyticsRange(filter, now);
    const cmp = resolveComparisonWindow(filter, { from, to, prevFrom, prevTo }, now);

    const [reservations, prevReservations, transactions, prevTransactions, activeSubscriptionsCount] = await Promise.all([
        prisma.reservation.findMany({
            where: { startTime: { gte: from, lt: to } },
            include: {
                user: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
                barber: { select: { id: true, name: true, imageUrl: true } },
                services: { include: { service: { select: { name: true } } } },
            },
        }),
        prisma.reservation.findMany({
            where: { startTime: { gte: prevFrom, lt: prevTo } },
            select: { id: true, status: true, totalPrice: true, userId: true, startTime: true },
        }),
        prisma.transaction.findMany({
            where: { createdAt: { gte: from, lt: to } },
            include: {
                user: { select: { fullName: true, email: true, avatarUrl: true } },
                items: true,
                refundOf: { select: { type: true } },
            },
            orderBy: { createdAt: "desc" },
        }),
        prisma.transaction.findMany({
            where: { createdAt: { gte: prevFrom, lt: cmp.prevToDate } },
            select: { id: true, totalAmount: true, tipAmount: true, type: true, reservationId: true, refundOf: { select: { type: true } }, items: { select: { productId: true, totalPrice: true } } },
        }),
        prisma.userSubscription.count({ where: { status: "ACTIVE", expiresAt: { gt: now } } }),
    ]);

    const turnover = calculateTurnover(transactions, reservations);
    const prevTurnover = calculateTurnover(prevTransactions, prevReservations as never);

    const booked = reservations.filter((r) => isBooked(r.status));
    const prevBookedCount = prevReservations.filter((r) => isBooked(r.status)).length;

    const totalAppointments = reservations.length;
    const completedAppointments = booked.length;
    const noShowAppointments = reservations.filter((r) => r.status === "NO_SHOW").length;
    const prevNoShowAppointments = prevReservations.filter((r) => r.status === "NO_SHOW").length;
    const noShowRate = totalAppointments > 0 ? (noShowAppointments / totalAppointments) * 100 : 0;
    const prevNoShowRate = prevReservations.length > 0 ? (prevNoShowAppointments / prevReservations.length) * 100 : 0;

    const bookedSoFar = booked.filter((r) => r.startTime.getTime() < now.getTime()).length;
    const prevBookedSoFar = prevReservations.filter((r) => isBooked(r.status) && r.startTime.getTime() < cmp.prevToDate.getTime()).length;
    const averageTicket =
        bookedSoFar > 0
            ? turnover.serviceRevenue / bookedSoFar
            : turnover.totalRevenue / Math.max(1, transactions.length);
    const prevAverageTicket =
        prevBookedSoFar > 0
            ? prevTurnover.serviceRevenue / prevBookedSoFar
            : prevTurnover.totalRevenue / Math.max(1, prevTransactions.length);

    const activeClientsCount = new Set(reservations.map((r) => r.userId)).size;
    const prevActiveClientsCount = new Set(prevReservations.map((r) => r.userId)).size;

    const revenueSparkline = generateSparklinePoints(
        booked.map((r) => ({ date: r.startTime, value: Number(r.totalPrice) })),
        from,
        to
    );
    const appointmentsSparkline = generateSparklinePoints(
        reservations.map((r) => ({ date: r.startTime, value: 1 })),
        from,
        to
    );
    const noShowSparkline = generateSparklinePoints(
        reservations.filter((r) => r.status === "NO_SHOW").map((r) => ({ date: r.startTime, value: 1 })),
        from,
        to
    );

    const hasCmp = cmp.realizedLabel !== null;
    const revenueDelta = hasCmp ? calculateDelta(turnover.totalRevenue, prevTurnover.totalRevenue) : 0;
    const appointmentsDelta = hasCmp ? calculateDelta(completedAppointments, prevBookedCount) : 0;
    const clientsDelta = hasCmp ? calculateDelta(activeClientsCount, prevActiveClientsCount) : 0;
    const ticketDelta = hasCmp ? calculateDelta(averageTicket, prevAverageTicket) : 0;
    const noShowDelta = hasCmp ? calculateDelta(noShowRate, prevNoShowRate) : 0;

    const recentTransactions: RecentTransactionRow[] = transactions.slice(0, 5).map((t) => ({
        id: t.id,
        number: t.number,
        createdAt: t.createdAt.toISOString(),
        totalAmount: canViewFinances ? Number(t.totalAmount) : 0,
        type: t.type,
        paymentMethod: t.paymentMethod,
        paymentType: t.paymentType,
        customerName: t.user?.fullName || "Klient salonu",
        customerAvatarUrl: t.user?.avatarUrl || null,
    }));

    const chartMap = new Map<string, ChartPoint>();
    for (const r of booked) {
        const { key, label: pointLabel } = chartBucketKey(r.startTime, bucket);
        const point = chartMap.get(key) ?? { label: pointLabel, revenue: 0, appointments: 0 };
        point.revenue += canViewFinances ? Number(r.totalPrice) : 0;
        point.appointments += 1;
        chartMap.set(key, point);
    }
    const chartData = Array.from(chartMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, p]) => ({ ...p, revenue: round2(p.revenue) }));

    let topServices: TopServiceRow[] = [];
    let barberPerformance: BarberPerformanceRow[] = [];

    if (includeRankings) {
        const serviceMap = new Map<string, TopServiceRow>();
        const barberMap = new Map<string, BarberPerformanceRow>();

        for (const r of booked) {
            for (const s of r.services) {
                const row = serviceMap.get(s.service.name) ?? { name: s.service.name, count: 0, revenue: 0 };
                row.count += 1;
                row.revenue += canViewFinances ? Number(s.priceAtBooking) : 0;
                serviceMap.set(s.service.name, row);
            }
            const b = r.barber;
            const row = barberMap.get(b.id) ?? {
                barberId: b.id,
                name: b.name,
                appointmentsCount: 0,
                revenue: 0,
                imageUrl: b.imageUrl,
            };
            row.appointmentsCount += 1;
            row.revenue += canViewFinances ? Number(r.totalPrice) : 0;
            barberMap.set(b.id, row);
        }

        topServices = Array.from(serviceMap.values()).sort((a, b) =>
            canViewFinances ? b.revenue - a.revenue : b.count - a.count
        );
        barberPerformance = Array.from(barberMap.values()).sort((a, b) =>
            canViewFinances ? b.revenue - a.revenue : b.appointmentsCount - a.appointmentsCount
        );
    }

    const money = (n: number) => (canViewFinances ? round2(n) : 0);

    return {
        period: { label, from: from.toISOString(), to: to.toISOString() },
        canViewFinances,
        kpi: {
            totalRevenue: money(turnover.totalRevenue),
            serviceRevenue: money(turnover.serviceRevenue),
            productRevenue: money(turnover.productRevenue),
            membershipRevenue: money(turnover.membershipRevenue),
            tipRevenue: money(turnover.tipRevenue),
            totalAppointments,
            completedAppointments,
            noShowAppointments,
            noShowRate: Math.round(noShowRate * 10) / 10,
            averageTicket: money(averageTicket),
            activeClientsCount,
            activeSubscriptionsCount,
            metrics: {
                revenue: {
                    value: money(turnover.totalRevenue),
                    deltaPercent: canViewFinances ? revenueDelta : 0,
                    comparisonLabel: cmp.realizedLabel,
                    isPositive: revenueDelta >= 0,
                    sparkline: canViewFinances ? revenueSparkline : [],
                    isRestricted: !canViewFinances,
                },
                appointments: {
                    value: completedAppointments,
                    deltaPercent: appointmentsDelta,
                    comparisonLabel: cmp.scheduledLabel,
                    isPositive: appointmentsDelta >= 0,
                    sparkline: appointmentsSparkline,
                },
                clients: {
                    value: activeClientsCount,
                    deltaPercent: clientsDelta,
                    comparisonLabel: cmp.scheduledLabel,
                    isPositive: clientsDelta >= 0,
                    sparkline: appointmentsSparkline,
                },
                averageTicket: {
                    value: money(averageTicket),
                    deltaPercent: canViewFinances ? ticketDelta : 0,
                    comparisonLabel: cmp.realizedLabel,
                    isPositive: ticketDelta >= 0,
                    sparkline: canViewFinances
                        ? revenueSparkline.map((v, i) => (appointmentsSparkline[i] > 0 ? round2(v / appointmentsSparkline[i]) : 0))
                        : [],
                    isRestricted: !canViewFinances,
                },
                noShowRate: {
                    value: Math.round(noShowRate * 10) / 10,
                    deltaPercent: noShowDelta,
                    comparisonLabel: cmp.scheduledLabel,
                    isPositive: noShowDelta <= 0,
                    sparkline: noShowSparkline,
                },
            },
        },
        recentTransactions,
        chartData,
        topServices,
        barberPerformance,
    };
}
