"use client";

import { useState } from "react";
import { Card } from "@/app/admin/_kit/ui";
import { formatPLN } from "@/lib/format";
import { BarChart3, TrendingUp, CalendarDays, Lock } from "lucide-react";
import type { SalonAnalyticsCore } from "@/lib/admin/salon-analytics";

interface DashboardRevenueChartProps {
    data: SalonAnalyticsCore;
}

/** Wykres pulpitu z przełącznikiem obrót / liczba wizyt (obrót tylko z uprawnieniem do finansów). */
export function DashboardRevenueChart({ data }: DashboardRevenueChartProps) {
    const { chartData, canViewFinances } = data;
    const [viewMetric, setViewMetric] = useState<"revenue" | "appointments">(
        canViewFinances ? "revenue" : "appointments"
    );
    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

    if (!chartData || chartData.length === 0) {
        return (
            <Card variant="default" padding="lg">
                <div className="flex items-center justify-between pb-4 border-b border-surface-container-high/60 mb-4">
                    <div className="flex items-center gap-2.5">
                        <BarChart3 className="w-5 h-5 text-primary" />
                        <h2 className="text-sm font-headline font-bold text-on-surface uppercase tracking-wide">
                            Dynamika Obrotu i Rezerwacji
                        </h2>
                    </div>
                </div>
                <div className="py-12 text-center text-xs text-on-surface-variant">
                    Brak danych dla wybranego okresu czasu.
                </div>
            </Card>
        );
    }

    const isRevenueMode = viewMetric === "revenue" && canViewFinances;
    const values = chartData.map((d) => (isRevenueMode ? d.revenue : d.appointments));
    const maxValue = Math.max(1, ...values);

    return (
        <Card variant="default" padding="lg" className="flex flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-surface-container-high/60 mb-6">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                        <BarChart3 className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <h2 className="text-sm font-headline font-bold text-on-surface uppercase tracking-wide">
                            {isRevenueMode ? "Obrót Salonu w Czasie" : "Liczba Zrealizowanych Wizyt"}
                        </h2>
                        <span className="text-xs text-on-surface-variant">
                            Rozkład operacyjny dla okresu: {data.period.label}
                        </span>
                    </div>
                </div>

                <div className="flex items-center gap-1 bg-surface-container-high/60 p-1 rounded-xl border border-surface-container-high">
                    {canViewFinances && (
                        <button
                            type="button"
                            onClick={() => setViewMetric("revenue")}
                            className={`min-h-11 px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${viewMetric === "revenue"
                                    ? "bg-primary text-on-primary shadow-xs"
                                    : "text-on-surface-variant hover:text-on-surface"
                                }`}
                        >
                            <TrendingUp className="w-3.5 h-3.5" />
                            <span>Obrót (PLN)</span>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => setViewMetric("appointments")}
                        className={`min-h-11 px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${viewMetric === "appointments" || !canViewFinances
                                ? "bg-primary text-on-primary shadow-xs"
                                : "text-on-surface-variant hover:text-on-surface"
                            }`}
                    >
                        <CalendarDays className="w-3.5 h-3.5" />
                        <span>Wizyty (szt.)</span>
                    </button>
                </div>
            </div>

            <div className="h-56 sm:h-64 flex items-end gap-2 sm:gap-3 pt-6 pb-2 px-1 relative">
                <div className="absolute inset-x-0 top-6 border-b border-surface-container-high/40" />
                <div className="absolute inset-x-0 top-1/2 border-b border-surface-container-high/30" />
                <div className="absolute inset-x-0 bottom-8 border-b border-surface-container-high/60" />

                {chartData.map((item, idx) => {
                    const val = isRevenueMode ? item.revenue : item.appointments;
                    const heightPercent = Math.max(8, Math.round((val / maxValue) * 100));
                    const isHovered = hoveredIndex === idx;

                    return (
                        <div
                            key={item.label}
                            className="flex-1 h-full flex flex-col justify-end items-center relative group cursor-pointer"
                            onMouseEnter={() => setHoveredIndex(idx)}
                            onMouseLeave={() => setHoveredIndex(null)}
                        >
                            {isHovered && (
                                <div className="absolute -top-12 z-20 px-3 py-1.5 rounded-xl bg-surface-container-lowest border border-primary/40 text-on-surface text-xs font-semibold shadow-xl whitespace-nowrap pointer-events-none animate-in fade-in zoom-in-95">
                                    <div className="tabular-nums text-primary font-bold">
                                        {canViewFinances ? formatPLN(item.revenue) : `${item.appointments} wizyt`}
                                    </div>
                                    <div className="text-xs text-on-surface-variant">
                                        {item.label} • {item.appointments} wizyt
                                    </div>
                                </div>
                            )}

                            <div className="w-full max-w-10 flex flex-col justify-end h-[calc(100%-28px)]">
                                <div
                                    style={{ height: `${heightPercent}%` }}
                                    className={`w-full rounded-t-lg transition-[height,background-color] ${isHovered
                                            ? "bg-primary shadow-lg shadow-primary/25"
                                            : "bg-primary/70 hover:bg-primary/90"
                                        }`}
                                />
                            </div>

                            <span className="h-6 text-xs tabular-nums font-medium text-on-surface-variant truncate max-w-full text-center mt-2">
                                {item.label}
                            </span>
                        </div>
                    );
                })}
            </div>

            <div className="mt-4 pt-3 border-t border-surface-container-high/60 flex items-center justify-between text-xs text-on-surface-variant">
                <span>
                    Szczytowy wynik:{" "}
                    <strong className="text-on-surface tabular-nums">
                        {isRevenueMode ? formatPLN(maxValue) : `${maxValue} wizyt`}
                    </strong>
                </span>
                {!canViewFinances && (
                    <span className="flex items-center gap-1 text-on-surface-variant">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Widok finansowy zablokowany (wymaga uprawnienia VIEW_FINANCES)</span>
                    </span>
                )}
            </div>
        </Card>
    );
}
