"use client";

import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { Card } from "@/app/admin/_kit/ui";
import { formatPLN } from "@/lib/format";
import {
    TrendingUp,
    TrendingDown,
    Minus,
    Lock,
} from "lucide-react";
import type { SalonAnalyticsCore } from "@/lib/admin/salon-analytics";

interface DashboardKpiCardsProps {
    data: SalonAnalyticsCore;
}

/**
 * Renderuje mały, lekki wykres SVG (sparkline) na podstawie tablicy wartości.
 */
function MiniSparkline({
    points,
    isPositive,
}: {
    points: number[];
    isPositive: boolean;
}) {
    if (!points || points.length < 2) return null;

    const width = 84;
    const height = 28;
    const padding = 2;

    const min = Math.min(...points);
    const max = Math.max(...points);
    const range = Math.max(1, max - min);

    const coords = points.map((val, idx) => {
        const x = padding + (idx / (points.length - 1)) * (width - 2 * padding);
        const y = height - padding - ((val - min) / range) * (height - 2 * padding);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const pathD = `M ${coords.join(" L ")}`;
    const strokeColor = isPositive ? "rgb(34, 197, 94)" : "rgb(239, 68, 68)";

    return (
        <svg
            width={width}
            height={height}
            className="overflow-visible opacity-80"
            aria-hidden="true"
        >
            <path
                d={pathD}
                fill="none"
                stroke={strokeColor}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

/**
 * Badge delty pokazujący zmianę procentową względem poprzedniego okresu.
 */
function DeltaBadge(props: { deltaPercent: number; isPositive: boolean; isRestricted?: boolean; comparisonLabel?: string | null }) {
    if (props.isRestricted) return <DeltaChip {...props} />;
    if (props.comparisonLabel === null) return <span className="text-xs text-on-surface-variant">Brak okresu do porównania</span>;
    return (
        <span className="flex flex-col items-start gap-0.5 min-w-0" title={props.comparisonLabel ?? undefined}>
            <DeltaChip {...props} />
            {props.comparisonLabel && <span className="text-xs text-on-surface-variant truncate max-w-full">{props.comparisonLabel}</span>}
        </span>
    );
}

function DeltaChip({
    deltaPercent,
    isPositive,
    isRestricted,
    comparisonLabel,
}: {
    deltaPercent: number;
    isPositive: boolean;
    isRestricted?: boolean;
    comparisonLabel?: string | null;
}) {
    const srLabel = comparisonLabel ? <span className="sr-only"> {comparisonLabel}</span> : null;
    if (isRestricted) {
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xl text-xs font-semibold bg-surface-container-high text-on-surface-variant">
                <Lock className="w-3 h-3" />
                <span>Zastrzeżone</span>
            </span>
        );
    }

    if (deltaPercent === 0) {
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xl text-xs font-semibold bg-surface-container-high text-on-surface-variant">
                <Minus className="w-3 h-3" />
                <span>0,0%</span>
                {srLabel}
            </span>
        );
    }

    const isUp = deltaPercent > 0;
    const colorClass = isPositive
        ? "bg-success-bg text-success-fg border border-success-border"
        : "bg-danger-bg text-danger-fg border border-danger-border";

    return (
        <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xl text-xs font-semibold ${colorClass}`}
        >
            {isUp ? (
                <TrendingUp className="w-3 h-3" />
            ) : (
                <TrendingDown className="w-3 h-3" />
            )}
            <span>
                {isUp ? "+" : ""}
                {deltaPercent.toFixed(1).replace(".", ",")}%
            </span>
            {srLabel}
        </span>
    );
}

/** Kafelki KPI pulpitu: obrót, wizyty, średni rachunek i obłożenie (kwoty tylko z uprawnieniem do finansów). */
export function DashboardKpiCards({ data }: DashboardKpiCardsProps) {
    const { kpi, canViewFinances } = data;
    const metrics = kpi.metrics;

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Card
                variant="default"
                padding="md"
                className="flex flex-col justify-between hover:border-primary/40 transition-colors"
            >
                <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-medium text-on-surface-variant">
                        Przychód całkowity
                    </span>
                </div>

                <div>
                    <div className="text-2xl sm:text-3xl font-headline font-black text-on-surface tracking-tight tabular-nums">
                        {canViewFinances ? (
                            formatPLN(kpi.totalRevenue)
                        ) : (
                            <span className="text-on-surface-variant text-xl flex items-center gap-2">
                                <Lock className="w-5 h-5 text-on-surface-variant" />
                                <span>Brak dostępu</span>
                            </span>
                        )}
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-surface-container-high/60">
                        <DeltaBadge
                            deltaPercent={metrics?.revenue?.deltaPercent || 0}
                            isPositive={metrics?.revenue?.isPositive ?? true}
                            comparisonLabel={metrics?.revenue?.comparisonLabel}
                            isRestricted={!canViewFinances}
                        />
                        {canViewFinances && metrics?.revenue?.sparkline && (
                            <MiniSparkline
                                points={metrics.revenue.sparkline}
                                isPositive={metrics.revenue.isPositive}
                            />
                        )}
                    </div>

                    {canViewFinances && (
                        <div className="flex items-center gap-2 mt-2 text-xs text-on-surface-variant flex-wrap">
                            <span className="text-primary font-bold">
                                Usługi: {formatPLN(kpi.serviceRevenue)}
                            </span>
                        </div>
                    )}
                </div>
            </Card>

            <Card
                variant="default"
                padding="md"
                className="flex flex-col justify-between hover:border-primary/40 transition-colors"
            >
                <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-medium text-on-surface-variant">
                        Wizyty zrealizowane
                    </span>
                </div>

                <div>
                    <div className="text-2xl sm:text-3xl font-headline font-black text-on-surface tracking-tight tabular-nums">
                        {kpi.completedAppointments}
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-surface-container-high/60">
                        <DeltaBadge
                            deltaPercent={metrics?.appointments?.deltaPercent || 0}
                            isPositive={metrics?.appointments?.isPositive ?? true}
                            comparisonLabel={metrics?.appointments?.comparisonLabel}
                        />
                        {metrics?.appointments?.sparkline && (
                            <MiniSparkline
                                points={metrics.appointments.sparkline}
                                isPositive={metrics.appointments.isPositive}
                            />
                        )}
                    </div>

                    <div className="flex items-center gap-1.5 mt-2 text-xs text-on-surface-variant">
                        <span>Wszystkich rezerwacji w okresie:</span>
                        <span className="text-on-surface font-bold tabular-nums">
                            {kpi.totalAppointments}
                        </span>
                    </div>
                </div>
            </Card>

            <Card
                variant="default"
                padding="md"
                className="flex flex-col justify-between hover:border-primary/40 transition-colors"
            >
                <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-medium text-on-surface-variant">
                        {canViewFinances ? "Średni koszyk" : "Klubowicze VIP"}
                    </span>
                </div>

                <div>
                    <div className="text-2xl sm:text-3xl font-headline font-black text-on-surface tracking-tight tabular-nums">
                        {canViewFinances ? (
                            formatPLN(kpi.averageTicket)
                        ) : (
                            kpi.activeSubscriptionsCount
                        )}
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-surface-container-high/60">
                        {canViewFinances ? (
                            <DeltaBadge
                                deltaPercent={metrics?.averageTicket?.deltaPercent || 0}
                                isPositive={metrics?.averageTicket?.isPositive ?? true}
                            comparisonLabel={metrics?.averageTicket?.comparisonLabel}
                            />
                        ) : (
                            <StatusBadge tone="success">Aktywni VIP</StatusBadge>
                        )}

                        {canViewFinances && metrics?.averageTicket?.sparkline && (
                            <MiniSparkline
                                points={metrics.averageTicket.sparkline}
                                isPositive={metrics.averageTicket.isPositive}
                            />
                        )}
                    </div>

                    <div className="flex items-center gap-1.5 mt-2 text-xs text-on-surface-variant">
                        {canViewFinances ? (
                            <>
                                <span>No-Show Rate:</span>
                                <span className="text-on-surface font-bold tabular-nums">
                                    {kpi.noShowRate}%
                                </span>
                            </>
                        ) : (
                            <span>Aktywnych subskrypcji w salonie</span>
                        )}
                    </div>
                </div>
            </Card>

            <Card
                variant="default"
                padding="md"
                className="flex flex-col justify-between hover:border-primary/40 transition-colors"
            >
                <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-medium text-on-surface-variant">
                        Klienci w salonie
                    </span>
                </div>

                <div>
                    <div className="text-2xl sm:text-3xl font-headline font-black text-on-surface tracking-tight tabular-nums">
                        {kpi.activeClientsCount}
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-surface-container-high/60">
                        <DeltaBadge
                            deltaPercent={metrics?.clients?.deltaPercent || 0}
                            isPositive={metrics?.clients?.isPositive ?? true}
                            comparisonLabel={metrics?.clients?.comparisonLabel}
                        />
                        {metrics?.clients?.sparkline && (
                            <MiniSparkline
                                points={metrics.clients.sparkline}
                                isPositive={metrics.clients.isPositive}
                            />
                        )}
                    </div>

                    <div className="flex items-center gap-1.5 mt-2 text-xs text-on-surface-variant">
                        <span>Unikalnych klientów w okresie</span>
                    </div>
                </div>
            </Card>
        </div>
    );
}
