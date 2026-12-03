"use client";

import { Ban, CalendarCheck, CheckCircle2, Hourglass, Receipt, Scissors, UserX } from "lucide-react";
import type { TodayCounts } from "@/lib/admin/today-board";

interface DashboardTodayCountsProps {
    counts: TodayCounts;
    occupancyPercent: number;
}

/** Liczniki dnia — wyłącznie stan "dziś", niezależnie od przełącznika okresu KPI. */
export function DashboardTodayCounts({ counts, occupancyPercent }: DashboardTodayCountsProps) {
    const tiles = [
        { label: "Wizyty dziś", value: counts.appointments, icon: CalendarCheck, tone: "text-on-surface" },
        { label: "W trakcie", value: counts.inProgress, icon: Scissors, tone: "text-primary" },
        { label: "Przed nami", value: counts.upcoming, icon: Hourglass, tone: "text-chart-2" },
        { label: "Rozliczone", value: counts.completed, icon: CheckCircle2, tone: "text-success-fg" },
        { label: "Do rozliczenia", value: counts.toSettle, icon: Receipt, tone: counts.toSettle > 0 ? "text-warning-fg" : "text-on-surface" },
        { label: "Odwołane", value: counts.cancellations, icon: Ban, tone: "text-on-surface" },
        { label: "No-show", value: counts.noShows, icon: UserX, tone: counts.noShows > 0 ? "text-danger-fg" : "text-on-surface" },
    ];

    return (
        <section aria-label="Liczniki dnia" className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
            {tiles.map(({ label, value, icon: Icon, tone }) => (
                <div key={label} className="rounded-2xl border border-surface-container-high bg-surface-container p-3 min-w-0">
                    <div className="flex items-center gap-1.5 text-xs text-on-surface-variant">
                        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden />
                        <span className="truncate">{label}</span>
                    </div>
                    <div className={`mt-1 text-2xl font-black font-headline tabular-nums ${tone}`}>{value}</div>
                </div>
            ))}
            <div className="rounded-2xl border border-surface-container-high bg-surface-container p-3 min-w-0">
                <div className="text-xs text-on-surface-variant truncate">Obłożenie</div>
                <div className="mt-1 text-2xl font-black font-headline tabular-nums text-on-surface">{occupancyPercent}%</div>
                <div className="mt-1.5 h-1.5 rounded-full bg-surface-container-high overflow-hidden" aria-hidden>
                    <div className="h-full bg-primary" style={{ width: `${Math.min(100, occupancyPercent)}%` }} />
                </div>
            </div>
        </section>
    );
}
