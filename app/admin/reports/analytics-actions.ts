"use server";

import { assertPermission } from "@/lib/auth/permissions";
import { computeSalonAnalytics, resolveAnalyticsRange, type AnalyticsFilter, type SalonAnalytics } from "@/lib/admin/salon-analytics";
import { prisma } from "@/lib/prisma";
import { toWarsawDayKey } from "@/lib/db/locks";
import { getMinutesFromDate } from "@/lib/time-utils";
import { getSalonOpeningHours, isoDayOfWeekFromKey } from "@/lib/settings/opening-hours";
import { buildOccupancyHeatmap, type HeatmapCell } from "@/lib/admin/occupancy-heatmap";

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Zakładka "Analityka" w Raportach: KPI z deltą, wykres, ranking usług i barberów dla dowolnego okresu.
 * Przeniesione z pulpitu (który pokazuje już tylko "Dziś" / "Ten tydzień").
 */
export async function getSalonAnalyticsReportAction(filter: AnalyticsFilter): Promise<SalonAnalytics> {
    await assertPermission("VIEW_FINANCES");

    const safe: AnalyticsFilter =
        filter.range === "custom"
            ? DAY_KEY_RE.test(filter.from ?? "") && DAY_KEY_RE.test(filter.to ?? "")
                ? { range: "custom", from: filter.from, to: filter.to }
                : { range: "month" }
            : { range: filter.range };

    return computeSalonAnalytics(safe, { canViewFinances: true, includeRankings: true });
}

export interface AnalyticsExtras {
    categoryRevenue: { category: string; revenue: number; visits: number }[];
    heatmap: { hours: number[]; cells: HeatmapCell[]; weeks: number };
}

/** Przychód według kategorii w wybranym okresie i mapa obłożenia godzinowego z ostatnich 8 tygodni. */
export async function getAnalyticsExtrasAction(filter: AnalyticsFilter): Promise<AnalyticsExtras> {
    await assertPermission("VIEW_FINANCES");
    const safe: AnalyticsFilter =
        filter.range === "custom" && DAY_KEY_RE.test(filter.from ?? "") && DAY_KEY_RE.test(filter.to ?? "")
            ? { range: "custom", from: filter.from, to: filter.to }
            : filter.range === "custom"
              ? { range: "month" }
              : { range: filter.range };
    const { from, to } = resolveAnalyticsRange(safe);
    const now = new Date();
    const WEEKS = 8;
    const heatFrom = new Date(now.getTime() - WEEKS * 7 * 86_400_000);

    const [lines, visits, opening, barberCount] = await Promise.all([
        prisma.reservationService.findMany({
            where: { reservation: { status: "COMPLETED", startTime: { gte: from, lt: to } } },
            select: { priceAtBooking: true, reservationId: true, service: { select: { category: true } } },
        }),
        prisma.reservation.findMany({
            where: { status: { notIn: ["CANCELLED", "NO_SHOW"] }, startTime: { gte: heatFrom, lt: now } },
            select: { startTime: true, endTime: true },
        }),
        getSalonOpeningHours(),
        prisma.barber.count({ where: { isActive: true } }),
    ]);

    const byCat = new Map<string, { revenue: number; visits: Set<string> }>();
    for (const l of lines) {
        const c = byCat.get(l.service.category) ?? { revenue: 0, visits: new Set<string>() };
        c.revenue += Number(l.priceAtBooking);
        c.visits.add(l.reservationId);
        byCat.set(l.service.category, c);
    }
    const categoryRevenue = [...byCat.entries()]
        .map(([category, v]) => ({ category, revenue: Math.round(v.revenue * 100) / 100, visits: v.visits.size }))
        .sort((a, b) => b.revenue - a.revenue);

    const heat = buildOccupancyHeatmap({
        visits: visits.map((v) => {
            const key = toWarsawDayKey(v.startTime);
            return { dayOfWeek: isoDayOfWeekFromKey(key), startMinute: getMinutesFromDate(v.startTime), endMinute: getMinutesFromDate(v.endTime) || 1440 };
        }),
        opening,
        barberCount,
        weeks: WEEKS,
    });
    return { categoryRevenue, heatmap: { ...heat, weeks: WEEKS } };
}
