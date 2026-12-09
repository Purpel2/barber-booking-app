"use client";

import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { formatPLN } from "@/lib/format";
import type { CashDrawerStatus, CashShiftCloseItem } from "../actions";

const dt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Kasetka: stan i dziennik zamknięć (tylko podgląd – zamknięcie zmiany jest w Kalendarzu, przy recepcji). */
export function CashHistoryPanel({ drawer, history }: { drawer: CashDrawerStatus; history: CashShiftCloseItem[] }) {
    const cs = drawer.currentShift;
    return (
        <section className="space-y-4 min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl border border-surface-container-high bg-surface-container p-4">
                    <p className="text-xs text-on-surface-variant">Zmiana od</p>
                    <p className="text-sm font-bold text-on-surface">{dt.format(new Date(cs.shiftStartedAt))}</p>
                </div>
                <div className="rounded-2xl border border-surface-container-high bg-surface-container p-4">
                    <p className="text-xs text-on-surface-variant">Gotówka w zmianie</p>
                    <p className="text-sm font-bold text-on-surface">{formatPLN(cs.cashRevenueSinceClose)} · {cs.cashTransactionsCount} transakcji</p>
                </div>
                <div className="rounded-2xl border border-primary/40 bg-surface-container p-4">
                    <p className="text-xs text-on-surface-variant">Oczekiwana gotówka</p>
                    <p className="text-lg font-bold text-primary">{formatPLN(cs.expectedCashInDrawer)}</p>
                    <Link href="/admin/calendar" className="min-h-11 inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline">
                        <CalendarDays className="w-4 h-4" aria-hidden /> Zamknij zmianę w Kalendarzu
                    </Link>
                </div>
            </div>
            <div className="rounded-2xl border border-surface-container-high bg-surface-container overflow-x-auto">
                <table className="w-full text-xs min-w-140">
                    <thead className="text-on-surface-variant text-left">
                        <tr className="border-b border-surface-container-high">
                            <th className="p-3">Zamknięto</th>
                            <th className="p-3">Przez</th>
                            <th className="p-3 text-right">Oczekiwano</th>
                            <th className="p-3 text-right">Policzono</th>
                            <th className="p-3 text-right">Różnica</th>
                        </tr>
                    </thead>
                    <tbody>
                        {history.length === 0 ? (
                            <tr><td colSpan={5} className="p-6 text-center text-on-surface-variant">Brak zamknięć zmian.</td></tr>
                        ) : (
                            history.map((h) => (
                                <tr key={h.id} className="border-b border-surface-container-high last:border-0">
                                    <td className="p-3 text-on-surface whitespace-nowrap">{dt.format(new Date(h.closedAt))}</td>
                                    <td className="p-3 text-on-surface">{h.closedByName}{h.notes ? <span className="block text-on-surface-variant">{h.notes}</span> : null}</td>
                                    <td className="p-3 text-right text-on-surface">{formatPLN(h.expectedCash)}</td>
                                    <td className="p-3 text-right text-on-surface">{formatPLN(h.actualCash)}</td>
                                    <td className={`p-3 text-right font-bold ${Math.abs(h.difference) < 0.005 ? "text-success-fg" : h.difference > 0 ? "text-warning-fg" : "text-danger-fg"}`}>
                                        {h.difference > 0 ? "+" : ""}{formatPLN(h.difference)}
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </section>
    );
}
