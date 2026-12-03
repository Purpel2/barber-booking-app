"use client";

import { useEffect, useState, useTransition } from "react";
import { Calendar } from "lucide-react";
import { Spinner } from "@/lib/ui/Spinner";
import { notify } from "@/lib/ui/notify";
import type { AnalyticsFilter, AnalyticsTimeRange, SalonAnalytics } from "@/lib/admin/salon-analytics";
import { getSalonAnalyticsReportAction } from "../analytics-actions";
import { DashboardKpiCards } from "@/app/admin/_components/DashboardKpiCards";
import { DashboardRevenueChart } from "@/app/admin/_components/DashboardRevenueChart";
import { AnalyticsTopServices } from "./AnalyticsTopServices";
import { AnalyticsBarberRanking } from "./AnalyticsBarberRanking";
import { AnalyticsExtras } from "./AnalyticsExtras";

const RANGES: { label: string; value: Exclude<AnalyticsTimeRange, "custom"> }[] = [
    { label: "Tydzień", value: "week" },
    { label: "Miesiąc", value: "month" },
    { label: "3 miesiące", value: "quarter" },
    { label: "Rok", value: "year" },
    { label: "Wszystko", value: "all" },
];

const chipClass = (active: boolean) =>
    `min-h-11 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
        active ? "bg-primary text-background" : "bg-surface-container hover:bg-surface-container-high text-on-surface-variant"
    }`;

/**
 * Zakładka "Analityka": KPI z deltą, wykres, ranking usług i barberów.
 * Montowana dopiero po wejściu w zakładkę — pierwszy fetch startuje przy montowaniu.
 */
export function AnalyticsPanel() {
    const [filter, setFilter] = useState<AnalyticsFilter>({ range: "month" });
    const [data, setData] = useState<SalonAnalytics | null>(null);
    const [customFrom, setCustomFrom] = useState("");
    const [customTo, setCustomTo] = useState("");
    const [isPending, startTransition] = useTransition();

    const load = (next: AnalyticsFilter) => {
        setFilter(next);
        startTransition(async () => {
            try {
                setData(await getSalonAnalyticsReportAction(next));
            } catch {
                notify.error("Nie udało się pobrać analityki.");
            }
        });
    };

    useEffect(() => {
        let alive = true;
        getSalonAnalyticsReportAction({ range: "month" })
            .then((res) => alive && setData(res))
            .catch(() => alive && notify.error("Nie udało się pobrać analityki."));
        return () => {
            alive = false;
        };
    }, []);

    const canApplyCustom = Boolean(customFrom && customTo && customFrom <= customTo);

    return (
        <div className="space-y-6 min-w-0">
            <div className="flex flex-col gap-3 bg-surface-container-lowest p-3.5 rounded-2xl border border-surface-container-high/60">
                <div className="flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-2 text-xs font-bold text-on-surface-variant mr-1">
                        <Calendar className="w-4 h-4 text-primary" aria-hidden />
                        Okres: <span className="text-on-surface">{data?.period.label ?? "…"}</span>
                    </span>
                    {RANGES.map((r) => (
                        <button
                            key={r.value}
                            type="button"
                            onClick={() => load({ range: r.value })}
                            disabled={isPending}
                            aria-pressed={filter.range === r.value}
                            className={chipClass(filter.range === r.value)}
                        >
                            {r.label}
                        </button>
                    ))}
                </div>
                <form
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (canApplyCustom) load({ range: "custom", from: customFrom, to: customTo });
                    }}
                >
                    <label className="flex flex-col gap-1 text-xs font-bold text-on-surface-variant">
                        Od
                        <input
                            type="date"
                            value={customFrom}
                            onChange={(e) => setCustomFrom(e.target.value)}
                            className="min-h-11 bg-surface-container border border-surface-container-high text-on-surface text-xs rounded-xl px-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-bold text-on-surface-variant">
                        Do
                        <input
                            type="date"
                            value={customTo}
                            onChange={(e) => setCustomTo(e.target.value)}
                            className="min-h-11 bg-surface-container border border-surface-container-high text-on-surface text-xs rounded-xl px-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        />
                    </label>
                    <button type="submit" disabled={!canApplyCustom || isPending} className={chipClass(filter.range === "custom")}>
                        Zastosuj
                    </button>
                </form>
            </div>

            {!data ? (
                <div className="flex justify-center py-16">
                    <Spinner />
                </div>
            ) : (
                <div className={`space-y-6 transition-opacity ${isPending ? "opacity-70" : ""}`}>
                    <DashboardKpiCards data={data} />
                    <DashboardRevenueChart data={data} />
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <AnalyticsTopServices data={data} />
                        <AnalyticsBarberRanking data={data} />
                    </div>
                    <AnalyticsExtras filter={filter} />
                </div>
            )}
        </div>
    );
}
