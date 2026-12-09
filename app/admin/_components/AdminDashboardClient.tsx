"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { BarChart3, Plus } from "lucide-react";
import { PageHeader } from "@/app/admin/_kit/ui";
import { formatPLN } from "@/lib/format";
import { getAdminDashboardData, type AdminDashboardData, type DashboardTimeRange } from "../actions";
import type { FrontDeskCashDrawerStatus } from "@/app/admin/calendar/cash-drawer-actions";
import { CheckoutModal } from "@/app/admin/calendar/CheckoutModal";
import { NewAppointmentModal } from "@/app/admin/calendar/_components/NewAppointmentModal";
import { NAV_BADGES_REFRESH_EVENT, requestNavBadgesRefresh } from "@/lib/admin/nav-badges";
import { DashboardTodayCounts } from "./DashboardTodayCounts";
import { DashboardAttentionCenter } from "./DashboardAttentionCenter";
import { DashboardBarberTimelines } from "./DashboardBarberTimelines";
import { DashboardFastWalkIn } from "./DashboardFastWalkIn";
import { DashboardCashDrawer } from "./DashboardCashDrawer";
import { DashboardKpiCards } from "./DashboardKpiCards";
import { DashboardRecentTransactions } from "./DashboardRecentTransactions";

interface AdminDashboardClientProps {
    initialData: AdminDashboardData;
    initialCashDrawer: FrontDeskCashDrawerStatus | null;
}

const RANGE_OPTIONS: { label: string; value: DashboardTimeRange }[] = [
    { label: "Dziś", value: "today" },
    { label: "Ten tydzień", value: "week" },
];

const AUTO_REFRESH_MS = 60_000;

const dateLabelFormatter = new Intl.DateTimeFormat("pl-PL", {
    timeZone: "Europe/Warsaw",
    weekday: "long",
    day: "numeric",
    month: "long",
});

/**
 * Pulpit „Dziś”: liczniki dnia, wolni barberzy i sprawy wymagające uwagi, oś barberów, KPI i kasetka.
 * Trendy, obłożenie godzinowe i rankingi są w Raportach (/admin/reports?tab=analytics).
 */
export default function AdminDashboardClient({ initialData, initialCashDrawer }: AdminDashboardClientProps) {
    const [data, setData] = useState<AdminDashboardData>(initialData);
    const [range, setRange] = useState<DashboardTimeRange>(initialData.range);
    const [checkoutReservationId, setCheckoutReservationId] = useState<string | null>(null);
    const [refreshToken, setRefreshToken] = useState(0);
    const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);
    const [isPending, startTransition] = useTransition();

    const { permissions, today } = data;

    const refresh = useCallback(
        (nextRange: DashboardTimeRange) => {
            startTransition(async () => {
                try {
                    const result = await getAdminDashboardData({ range: nextRange });
                    setData(result);
                    setRefreshToken((t) => t + 1);
                } catch {
                }
            });
        },
        []
    );

    useEffect(() => {
        const tick = () => {
            if (document.visibilityState === "visible") refresh(range);
        };
        const timer = window.setInterval(tick, AUTO_REFRESH_MS);
        document.addEventListener("visibilitychange", tick);
        window.addEventListener(NAV_BADGES_REFRESH_EVENT, tick);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener("visibilitychange", tick);
            window.removeEventListener(NAV_BADGES_REFRESH_EVENT, tick);
        };
    }, [range, refresh]);

    const handleRangeChange = (next: DashboardTimeRange) => {
        if (next === range) return;
        setRange(next);
        refresh(next);
    };

    const handleMutation = () => {
        requestNavBadgesRefresh();
    };

    const dateLabel = dateLabelFormatter.format(new Date(`${today.date}T12:00:00Z`));

    return (
        <div className="flex flex-col gap-6 w-full min-w-0">
            <PageHeader
                title="Pulpit"
                subtitle={`Dziś: ${dateLabel} · stan na ${today.nowTime}`}
                actions={
                    permissions.canManageAppointments ? (
                        <button
                            type="button"
                            onClick={() => setIsNewAppointmentOpen(true)}
                            className="min-h-11 px-4 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold inline-flex items-center gap-2 cursor-pointer shadow-md shadow-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background transition-colors"
                        >
                            <Plus className="w-4 h-4" aria-hidden />
                            Nowa wizyta
                        </button>
                    ) : undefined
                }
            />

            {isNewAppointmentOpen && (
                <NewAppointmentModal
                    isOpen
                    onClose={() => setIsNewAppointmentOpen(false)}
                    onSuccess={handleMutation}
                    initialDate={today.date}
                    barbers={today.barbers.filter((b) => b.isWorking).concat(today.barbers.filter((b) => !b.isWorking)).map((b) => ({ id: b.barberId, name: b.name }))}
                />
            )}

            <DashboardTodayCounts counts={today.counts} occupancyPercent={today.occupancyPercent} />

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 min-w-0">
                {permissions.canManageAppointments && (
                    <div className="min-w-0">
                        <DashboardFastWalkIn refreshToken={refreshToken} onWalkInCreated={handleMutation} />
                    </div>
                )}
                <div className={`min-w-0 ${permissions.canManageAppointments ? "xl:col-span-2" : "xl:col-span-3"}`}>
                    <DashboardAttentionCenter items={data.attentionItems} onCheckout={setCheckoutReservationId} />
                </div>
            </div>

            <DashboardBarberTimelines today={today} canManageAppointments={permissions.canManageAppointments} onCheckout={setCheckoutReservationId} />

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 min-w-0 items-start">
            <section aria-labelledby="kpi-heading" className={`flex flex-col gap-4 min-w-0 ${initialCashDrawer ? "xl:col-span-2" : "xl:col-span-3"}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 id="kpi-heading" className="text-xs font-bold uppercase tracking-wider text-on-surface">
                        Wyniki · {data.period.label}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                        <div
                            role="radiogroup"
                            aria-label="Okres wyników"
                            className="flex items-center gap-1 bg-surface-container p-1 rounded-xl border border-surface-container-high"
                        >
                            {RANGE_OPTIONS.map((opt) => (
                                <button
                                    key={opt.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={range === opt.value}
                                    onClick={() => handleRangeChange(opt.value)}
                                    disabled={isPending}
                                    className={`min-h-11 px-4 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                        range === opt.value
                                            ? "bg-primary text-on-primary shadow-md shadow-primary/25"
                                            : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                                    }`}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                        {permissions.canViewFinances && (
                            <Link
                                href="/admin/reports?tab=analytics"
                                className="min-h-11 inline-flex items-center gap-1.5 px-3 rounded-xl border border-surface-container-high bg-surface-container-high text-xs font-bold text-on-surface hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                <BarChart3 className="w-4 h-4 text-primary" aria-hidden />
                                Pełna analityka
                            </Link>
                        )}
                    </div>
                </div>

                <div className={`flex flex-col gap-6 transition-opacity ${isPending ? "opacity-70" : ""}`}>
                    {data.revenueBenchmark && (
                        <p className="text-xs text-on-surface-variant" role="status">
                            Obrót do tej godziny vs średnia z {data.revenueBenchmark.weeks} poprzednich takich samych dni ({formatPLN(data.revenueBenchmark.average)}):{" "}
                            {data.revenueBenchmark.deltaPercent == null ? (
                                <span className="text-on-surface">brak danych do porównania</span>
                            ) : (
                                <strong className={data.revenueBenchmark.deltaPercent >= 0 ? "text-success-fg" : "text-warning-fg"}>
                                    {data.revenueBenchmark.deltaPercent >= 0 ? "+" : ""}
                                    {data.revenueBenchmark.deltaPercent}%
                                </strong>
                            )}
                        </p>
                    )}
                    <DashboardKpiCards data={data} />
                    <DashboardRecentTransactions data={data} />
                </div>
            </section>
            {initialCashDrawer && (
                <div className="min-w-0">
                    <DashboardCashDrawer initialStatus={initialCashDrawer} />
                </div>
            )}
            </div>

            {checkoutReservationId && (
                <CheckoutModal
                    isOpen
                    reservationId={checkoutReservationId}
                    onClose={() => setCheckoutReservationId(null)}
                    onSuccess={() => {
                        setCheckoutReservationId(null);
                        handleMutation();
                    }}
                    onReservationUpdated={handleMutation}
                />
            )}
        </div>
    );
}
