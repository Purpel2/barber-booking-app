"use client";

import { useState, useTransition } from "react";
import { Banknote, BarChart3, Loader2, Scissors, TrendingUp } from "lucide-react";
import { PageHeader } from "@/app/admin/_kit/ui";
import { notify } from "@/lib/ui/notify";
import { AnalyticsPanel } from "./_components/AnalyticsPanel";
import { OverviewPanel } from "./_components/OverviewPanel";
import { CommissionsPanel } from "./_components/CommissionsPanel";
import { RetentionPanel } from "./_components/RetentionPanel";
import { CashHistoryPanel } from "./_components/CashHistoryPanel";
import type { BarberCommissionItem, CashDrawerStatus, CashShiftCloseItem, FinancialOverviewReport, ReportFilters, RetentionReportRow } from "./actions";
import { getBarberCommissionsReport, getFinancialOverviewReport, getRetentionMetricsAction } from "./actions";

export type ReportsTab = "overview" | "analytics" | "cash-drawer" | "commissions";

const PRESETS: [NonNullable<ReportFilters["preset"]>, string][] = [
    ["today", "Dziś"],
    ["week", "Tydzień"],
    ["month", "Miesiąc"],
    ["year", "Rok"],
];

/**
 * Raporty: obroty, analityka + retencja, kasetka (podgląd) i prowizje z zestawieniami wypłat.
 * Edycja stawek prowizji → profil barbera; zamknięcie zmiany → Kalendarz.
 */
export default function ReportsClient({
    initialTab = "overview",
    initialOverview,
    initialCashDrawer,
    initialCashHistory,
    initialCommissions,
    initialRetention,
}: {
    initialTab?: ReportsTab;
    initialOverview: FinancialOverviewReport;
    initialCashDrawer: CashDrawerStatus;
    initialCashHistory: CashShiftCloseItem[];
    initialCommissions: BarberCommissionItem[];
    initialRetention: RetentionReportRow[];
}) {
    const [tab, setTab] = useState<ReportsTab>(initialTab);
    const [filters, setFilters] = useState<ReportFilters>({ preset: "month" });
    const [overview, setOverview] = useState(initialOverview);
    const [commissions, setCommissions] = useState(initialCommissions);
    const [retention, setRetention] = useState(initialRetention);
    const [customFrom, setCustomFrom] = useState(initialOverview.period.startDate);
    const [customTo, setCustomTo] = useState(initialOverview.period.endDate);
    const [isPending, startTransition] = useTransition();

    const apply = (next: ReportFilters) => {
        setFilters(next);
        startTransition(async () => {
            try {
                const [o, c, r] = await Promise.all([getFinancialOverviewReport(next), getBarberCommissionsReport(next), getRetentionMetricsAction(next)]);
                setOverview(o);
                setCommissions(c);
                setRetention(r);
                setCustomFrom(o.period.startDate);
                setCustomTo(o.period.endDate);
            } catch {
                notify.error("Nie udało się odświeżyć raportu.");
            }
        });
    };

    const tabs: [ReportsTab, string, typeof TrendingUp][] = [
        ["overview", "Obroty", TrendingUp],
        ["analytics", "Analityka i retencja", BarChart3],
        ["commissions", "Prowizje i wypłaty", Scissors],
        ["cash-drawer", "Kasetka", Banknote],
    ];
    const showPeriod = tab !== "cash-drawer";
    const field = "min-h-11 bg-surface-input border border-surface-container-high rounded-xl px-2 text-xs text-on-surface outline-none focus-visible:ring-2 focus-visible:ring-primary";

    return (
        <div className="flex flex-col gap-6 w-full min-w-0">
            <PageHeader title="Raporty" subtitle="Obroty, powroty klientów, prowizje i kasa" />

            <div role="tablist" aria-label="Sekcje raportów" className="flex gap-2 overflow-x-auto pb-1">
                {tabs.map(([id, label, Icon]) => (
                    <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={tab === id}
                        onClick={() => setTab(id)}
                        className={`min-h-11 px-4 rounded-xl text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                            tab === id ? "bg-primary text-on-primary" : "bg-surface-container border border-surface-container-high text-on-surface-variant"
                        }`}
                    >
                        <Icon className="w-4 h-4" aria-hidden /> {label}
                    </button>
                ))}
            </div>

            {showPeriod && tab !== "analytics" && (
                <section aria-label="Okres raportu" className="flex flex-wrap items-end gap-2 rounded-2xl border border-surface-container-high bg-surface-container p-3">
                    <div className="flex gap-2 overflow-x-auto max-w-full">
                        {PRESETS.map(([id, label]) => (
                            <button
                                key={id}
                                type="button"
                                aria-pressed={filters.preset === id}
                                onClick={() => apply({ preset: id })}
                                className={`min-h-11 px-3 rounded-xl text-xs font-bold whitespace-nowrap border cursor-pointer ${
                                    filters.preset === id ? "bg-primary text-on-primary border-primary" : "bg-surface-input border-surface-container-high text-on-surface-variant"
                                }`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                    <label className="text-xs text-on-surface-variant flex flex-col gap-1">Od<input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className={field} /></label>
                    <label className="text-xs text-on-surface-variant flex flex-col gap-1">Do<input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className={field} /></label>
                    <button type="button" onClick={() => apply({ preset: "custom", startDate: customFrom, endDate: customTo })} className="min-h-11 px-3 rounded-xl bg-surface-input border border-surface-container-high text-xs font-bold text-on-surface cursor-pointer">
                        Pokaż
                    </button>
                    {isPending && <Loader2 className="w-4 h-4 animate-spin text-on-surface-variant self-center" aria-label="Wczytywanie" />}
                    <span className="text-xs text-on-surface-variant self-center ml-auto">{overview.period.startDate} – {overview.period.endDate}</span>
                </section>
            )}

            {tab === "overview" && <OverviewPanel overview={overview} />}
            {tab === "analytics" && (
                <div className="space-y-6">
                    <AnalyticsPanel />
                    <RetentionPanel rows={retention} />
                </div>
            )}
            {tab === "commissions" && <CommissionsPanel commissions={commissions} filters={filters} />}
            {tab === "cash-drawer" && <CashHistoryPanel drawer={initialCashDrawer} history={initialCashHistory} />}
        </div>
    );
}
