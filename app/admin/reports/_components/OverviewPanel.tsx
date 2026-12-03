"use client";

import { formatPLN } from "@/lib/format";
import { Banknote, CreditCard, QrCode, Globe } from "lucide-react";
import type { FinancialOverviewReport } from "../actions";

/** Zakładka "Obroty": KPI, formy płatności i trend dzienny (doby Europe/Warsaw). */
export function OverviewPanel({ overview }: { overview: FinancialOverviewReport }) {
    return (
        <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-surface-container-lowest p-5 rounded-2xl border border-surface-container-high/60 shadow-xl space-y-2">
                    <span className="text-xs font-black uppercase tracking-wider text-on-surface-variant block">
                        Łączny Obrót
                    </span>
                    <div className="text-3xl font-headline font-black text-primary">
                        {formatPLN(overview.totalRevenue)}
                    </div>
                    <div className="text-xs text-on-surface-variant">
                        Transakcji: <strong>{overview.transactionsCount}</strong>
                    </div>
                </div>

                <div className="bg-surface-container-lowest p-5 rounded-2xl border border-surface-container-high/60 shadow-xl space-y-2">
                    <span className="text-xs font-black uppercase tracking-wider text-on-surface-variant block">
                        Usługi Fryzjerskie
                    </span>
                    <div className="text-3xl font-headline font-black text-on-surface">
                        {formatPLN(overview.servicesRevenue)}
                    </div>
                    <div className="text-xs text-on-surface-variant">
                        Wizyt: <strong>{overview.completedAppointmentsCount}</strong>
                    </div>
                </div>

                <div className="bg-surface-container-lowest p-5 rounded-2xl border border-surface-container-high/60 shadow-xl space-y-2">
                    <span className="text-xs font-black uppercase tracking-wider text-on-surface-variant block">
                        Subskrypcje VIP
                    </span>
                    <div className="text-3xl font-headline font-black text-success-fg">
                        {formatPLN(overview.membershipRevenue)}
                    </div>
                    <div className="text-xs text-on-surface-variant">Opłaty abonamentowe Klubu VIP</div>
                </div>

                <div className="bg-surface-container-lowest p-5 rounded-2xl border border-surface-container-high/60 shadow-xl space-y-2">
                    <span className="text-xs font-black uppercase tracking-wider text-on-surface-variant block">
                        Średni Paragon (AOV)
                    </span>
                    <div className="text-3xl font-headline font-black text-warning-fg">
                        {formatPLN(overview.averageOrderValue)}
                    </div>
                    <div className="text-xs text-on-surface-variant">
                        Napiwki personelu: <strong>+{formatPLN(overview.totalTips)}</strong> (osobno, poza usługami)
                    </div>
                </div>
            </div>

            <section aria-labelledby="tips-heading" className="bg-surface-container-lowest p-6 rounded-2xl border border-surface-container-high/60 shadow-xl space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 id="tips-heading" className="font-headline font-bold text-base text-on-surface uppercase tracking-wide">
                        Napiwki personelu
                    </h3>
                    <span className="text-sm text-on-surface-variant">
                        Razem <strong className="text-on-surface tabular-nums">{formatPLN(overview.totalTips)}</strong>
                    </span>
                </div>
                {overview.tipsByBarber.length === 0 ? (
                    <p className="text-sm text-on-surface-variant">Brak napiwków w tym okresie.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm" data-testid="tips-by-barber">
                            <thead>
                                <tr className="text-left text-xs uppercase tracking-wider text-on-surface-variant">
                                    <th scope="col" className="py-2 pr-3 font-bold">Barber</th>
                                    <th scope="col" className="py-2 pr-3 font-bold text-right">Napiwki</th>
                                    <th scope="col" className="py-2 font-bold text-right">W tym gotówką</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-surface-container-high/60">
                                {overview.tipsByBarber.map((t) => (
                                    <tr key={t.barberId}>
                                        <td className="py-2 pr-3 text-on-surface">{t.barberName}</td>
                                        <td className="py-2 pr-3 text-right tabular-nums font-semibold text-on-surface">{formatPLN(t.total)}</td>
                                        <td className="py-2 text-right tabular-nums text-on-surface-variant">{formatPLN(t.cash)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            <div className="bg-surface-container-lowest p-6 rounded-2xl border border-surface-container-high/60 shadow-xl space-y-4">
                <h3 className="font-headline font-bold text-base text-on-surface uppercase tracking-wide">
                    Struktura Płatności Salonu
                </h3>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
                    <div className="p-4 rounded-xl bg-surface-container border border-surface-container-high/60 space-y-1">
                        <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                            <Banknote className="w-4 h-4 text-success-fg" />
                            <span>Gotówka (Kasa POS)</span>
                        </div>
                        <div className="text-xl font-headline font-bold text-on-surface">
                            {formatPLN(overview.paymentBreakdown.cash)}
                        </div>
                        <div className="text-xs text-on-surface-variant">
                            {overview.totalRevenue > 0
                                ? Math.round((overview.paymentBreakdown.cash / overview.totalRevenue) * 100)
                                : 0}
                            % całości
                        </div>
                    </div>

                    <div className="p-4 rounded-xl bg-surface-container border border-surface-container-high/60 space-y-1">
                        <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                            <CreditCard className="w-4 h-4 text-primary" />
                            <span>Karta w Salonie</span>
                        </div>
                        <div className="text-xl font-headline font-bold text-on-surface">
                            {formatPLN(overview.paymentBreakdown.card)}
                        </div>
                        <div className="text-xs text-on-surface-variant">
                            {overview.totalRevenue > 0
                                ? Math.round((overview.paymentBreakdown.card / overview.totalRevenue) * 100)
                                : 0}
                            % całości
                        </div>
                    </div>

                    <div className="p-4 rounded-xl bg-surface-container border border-surface-container-high/60 space-y-1">
                        <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                            <QrCode className="w-4 h-4 text-warning-fg" />
                            <span>BLIK w Salonie</span>
                        </div>
                        <div className="text-xl font-headline font-bold text-on-surface">
                            {formatPLN(overview.paymentBreakdown.blik)}
                        </div>
                        <div className="text-xs text-on-surface-variant">
                            {overview.totalRevenue > 0
                                ? Math.round((overview.paymentBreakdown.blik / overview.totalRevenue) * 100)
                                : 0}
                            % całości
                        </div>
                    </div>

                    <div className="p-4 rounded-xl bg-surface-container border border-surface-container-high/60 space-y-1">
                        <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                            <Globe className="w-4 h-4 text-primary" />
                            <span>Płatności online</span>
                        </div>
                        <div className="text-xl font-headline font-bold text-on-surface">
                            {formatPLN(overview.paymentBreakdown.online)}
                        </div>
                        <div className="text-xs text-on-surface-variant">
                            {overview.totalRevenue > 0
                                ? Math.round((overview.paymentBreakdown.online / overview.totalRevenue) * 100)
                                : 0}
                            % całości
                        </div>
                    </div>
                </div>
            </div>

            <div className="bg-surface-container-lowest rounded-2xl border border-surface-container-high/60 overflow-hidden shadow-xl">
                <div className="p-5 border-b border-surface-container-high/60">
                    <h3 className="font-headline font-bold text-base text-on-surface uppercase tracking-wide">
                        Zestawienie Dzień po Dniu
                    </h3>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-surface-container-high/60 text-xs font-black uppercase tracking-wider text-on-surface-variant/80 bg-surface-container">
                                <th className="py-3.5 px-5">Data</th>
                                <th className="py-3.5 px-5 text-center">Transakcje</th>
                                <th className="py-3.5 px-5 text-right">Usługi (zł)</th>
                                <th className="py-3.5 px-5 text-right">Obrót Łączny (zł)</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-surface-container-high/40 text-xs font-medium">
                            {overview.dailyTrend.length === 0 ? (
                                <tr>
                                    <td colSpan={4} className="py-8 text-center text-on-surface-variant">
                                        Brak transakcji w wybranym okresie.
                                    </td>
                                </tr>
                            ) : (
                                overview.dailyTrend.map((d) => (
                                    <tr key={d.date} className="hover:bg-surface-container/50 transition-colors">
                                        <td className="py-3 px-5 tabular-nums font-bold text-on-surface">
                                            {d.date}
                                        </td>
                                        <td className="py-3 px-5 text-center text-on-surface-variant">
                                            {d.count}
                                        </td>
                                        <td className="py-3 px-5 text-right text-on-surface">
                                            {formatPLN(d.services)}
                                        </td>
                                        <td className="py-3 px-5 text-right font-black tabular-nums text-primary text-sm">
                                            {formatPLN(d.total)}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
