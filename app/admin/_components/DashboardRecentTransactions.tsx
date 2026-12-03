"use client";

import Link from "next/link";
import { Card } from "@/app/admin/_kit/ui";
import { Avatar } from "@/lib/ui/Avatar";
import { formatPLN } from "@/lib/format";
import { CreditCard, ChevronRight, Lock } from "lucide-react";
import type { SalonAnalyticsCore } from "@/lib/admin/salon-analytics";

interface DashboardRecentTransactionsProps {
    data: SalonAnalyticsCore;
}

/** Lista ostatnich transakcji na pulpicie; bez uprawnienia do finansów pokazuje tylko informację o braku dostępu. */
export function DashboardRecentTransactions({ data }: DashboardRecentTransactionsProps) {
    const { recentTransactions, canViewFinances } = data;

    return (
        <Card variant="default" padding="lg">
            <div className="flex items-center justify-between pb-4 border-b border-surface-container-high/60 mb-4">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                        <CreditCard className="w-4 h-4 text-primary" />
                    </div>
                    <div>
                        <h2 className="text-xs font-headline font-bold uppercase tracking-wider text-on-surface">
                            Ostatnie Operacje Finansowe i Wizyty
                        </h2>
                    </div>
                </div>
                {canViewFinances ? (
                    <Link
                        href="/admin/transactions"
                        className="text-xs text-primary hover:underline font-bold flex items-center gap-1"
                    >
                        <span>Pełny rejestr księgowy</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                ) : (
                    <span className="text-xs text-on-surface-variant flex items-center gap-1">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Widok ograniczony</span>
                    </span>
                )}
            </div>

            {recentTransactions.length === 0 ? (
                <p className="text-xs text-on-surface-variant py-8 text-center">
                    Brak zarejestrowanych transakcji w tym okresie.
                </p>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-surface-container-high/60 text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                                <th className="py-2.5 px-3">Numer</th>
                                <th className="py-2.5 px-3">Klient</th>
                                <th className="py-2.5 px-3">Typ</th>
                                <th className="py-2.5 px-3">Płatność</th>
                                <th className="py-2.5 px-3 text-right">
                                    {canViewFinances ? "Kwota" : "Status"}
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-surface-container-high/40 text-xs">
                            {recentTransactions.map((tx) => (
                                <tr
                                    key={tx.id}
                                    className="hover:bg-surface-container-high/40 transition-colors"
                                >
                                    <td className="py-3 px-3 tabular-nums font-bold text-primary">
                                        {tx.number}
                                    </td>
                                    <td className="py-3 px-3">
                                        <div className="flex items-center gap-2.5">
                                            <Avatar
                                                src={tx.customerAvatarUrl}
                                                name={tx.customerName}
                                                size="sm"
                                            />
                                            <span className="text-on-surface font-semibold text-xs">
                                                {tx.customerName}
                                            </span>
                                        </div>
                                    </td>
                                    <td className="py-3 px-3">
                                        <span className="px-2 py-0.5 rounded text-xs font-semibold bg-surface-container-high text-on-surface border border-surface-container-high">
                                            {tx.type === "APPOINTMENT"
                                                ? "Wizyta"
                                                : tx.type === "TIP"
                                                ? "Napiwek"
                                                : tx.type === "PRODUCT_SALE"
                                                ? "Dopłata"
                                                : tx.type === "REFUND"
                                                ? "Zwrot"
                                                : "Subskrypcja"}
                                        </span>
                                    </td>
                                    <td className="py-3 px-3 text-on-surface-variant">
                                        {tx.paymentMethod === "ONLINE"
                                            ? "Online"
                                            : tx.paymentType === "CARD"
                                            ? "Karta"
                                            : tx.paymentType === "BLIK"
                                            ? "BLIK"
                                            : "Gotówka"}
                                    </td>
                                    <td className="py-3 px-3 text-right font-bold text-on-surface tabular-nums">
                                        {canViewFinances ? (
                                            formatPLN(tx.totalAmount)
                                        ) : (
                                            <span className="text-success-fg">Zarejestrowana</span>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </Card>
    );
}
