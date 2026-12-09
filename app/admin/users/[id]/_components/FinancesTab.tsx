"use client";

import { Receipt } from "lucide-react";
import { formatPLN } from "@/lib/format";
import type { UserProfile360Data } from "../../actions";
import { PAYMENT_LABEL, TRANSACTION_TYPE, card, fmtDateTime } from "./format";

/** Finanse klienta: podsumowanie i paragony POS (zwroty jako korekty ujemne). */
export function FinancesTab({ profile }: { profile: UserProfile360Data }) {
    const tx = profile.transactions;
    const sales = tx.filter((t) => !t.isRefund);
    const refunds = tx.filter((t) => t.isRefund);
    const tips = sales.reduce((a, t) => a + t.tipAmount, 0);
    const discounts = sales.reduce((a, t) => a + t.discountAmount, 0);
    const refundTotal = refunds.reduce((a, t) => a + Math.abs(t.totalAmount), 0);

    const stats = [
        ["Łącznie", formatPLN(profile.metrics.totalSpent ?? 0)],
        ["Napiwki", formatPLN(tips)],
        ["Rabaty", formatPLN(discounts)],
        ["Zwroty", formatPLN(refundTotal)],
    ];

    return (
        <section className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {stats.map(([l, v]) => (
                    <div key={l} className={card}>
                        <p className="text-xs text-on-surface-variant">{l}</p>
                        <p className="text-base font-bold text-on-surface mt-1">{v}</p>
                    </div>
                ))}
            </div>
            {profile.isVip && (
                <p className="text-xs rounded-xl border border-primary/30 bg-primary/10 text-on-surface p-3">
                    Klub VIP: {profile.vipPlanName}{profile.vipExpiresAt ? ` · okres do ${fmtDateTime(profile.vipExpiresAt)}` : ""}.
                </p>
            )}
            {tx.length === 0 ? (
                <div className={`${card} text-center py-10`}>
                    <Receipt className="w-8 h-8 mx-auto text-on-surface-variant" aria-hidden />
                    <p className="text-xs text-on-surface-variant mt-2">Brak transakcji.</p>
                </div>
            ) : (
                <ul className="space-y-2">
                    {tx.map((t) => (
                        <li key={t.id} className={`${card} flex flex-col sm:flex-row sm:items-center justify-between gap-2`}>
                            <div className="min-w-0">
                                <p className="text-xs font-bold text-on-surface">
                                    {t.number} · {TRANSACTION_TYPE[t.type] ?? t.type}
                                </p>
                                <p className="text-xs text-on-surface-variant">
                                    {fmtDateTime(t.createdAt)} · {PAYMENT_LABEL[t.paymentMethod] ?? t.paymentMethod}
                                    {t.tipAmount > 0 ? ` · napiwek ${formatPLN(t.tipAmount)}` : ""}
                                </p>
                                {t.items.length > 0 && <p className="text-xs text-on-surface-variant wrap-break-word">{t.items.join(", ")}</p>}
                            </div>
                            <p className={`text-sm font-bold shrink-0 ${t.isRefund ? "text-danger-fg" : "text-on-surface"}`}>{formatPLN(t.totalAmount)}</p>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
