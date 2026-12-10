"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ChevronRight, Phone, Receipt, ShieldAlert, UserRound } from "lucide-react";
import { Card } from "@/app/admin/_kit/ui";
import type { DashboardAttentionItem } from "../actions";

interface DashboardAttentionCenterProps {
    items: DashboardAttentionItem[];
    onCheckout: (reservationId: string) => void;
}

const ICON: Record<DashboardAttentionItem["type"], ReactNode> = {
    UNSETTLED_VISIT: <Receipt className="w-4 h-4 text-warning-fg" aria-hidden />,
    NO_SHOW_RISK: <ShieldAlert className="w-4 h-4 text-danger-fg" aria-hidden />,
};

const SEVERITY: Record<DashboardAttentionItem["severity"], string> = {
    danger: "border-danger-border bg-danger-bg",
    warning: "border-warning-border bg-warning-bg",
    info: "border-chart-2/40 bg-chart-2/15",
};

const actionButtonClass =
    "min-h-11 shrink-0 inline-flex items-center gap-1 px-3 rounded-xl bg-surface-container-high hover:bg-surface-container-highest border border-surface-container-high text-on-surface text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer";

/**
 * „Wymaga uwagi”: wizyta do rozliczenia otwiera kasę (CheckoutModal); przy ryzyku no-show karta klienta
 * i „Zadzwoń”, które najpierw pokazuje numer, a połączenie rusza dopiero po drugim dotknięciu.
 */
export function DashboardAttentionCenter({ items, onCheckout }: DashboardAttentionCenterProps) {
    const [callFor, setCallFor] = useState<string | null>(null);
    if (items.length === 0) {
        return (
            <Card variant="default" padding="md" className="border-success-border bg-success-bg">
                <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-success/20">
                        <CheckCircle2 className="w-5 h-5 text-success-fg" aria-hidden />
                    </div>
                    <div>
                        <h2 className="text-xs font-bold text-on-surface uppercase tracking-wider">Wszystko pod kontrolą</h2>
                        <p className="text-xs text-on-surface-variant mt-0.5">
                            Brak wizyt do rozliczenia i ryzyka no-show.
                        </p>
                    </div>
                </div>
            </Card>
        );
    }

    return (
        <section aria-labelledby="attention-heading" className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-warning-fg" aria-hidden />
                <h2 id="attention-heading" className="text-xs font-bold uppercase tracking-wider text-on-surface">
                    Wymaga uwagi ({items.reduce((acc, i) => acc + i.count, 0)})
                </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {items.map((item) => (
                    <Card key={item.id} variant="default" padding="md" className={`flex flex-col gap-3 min-w-0 ${SEVERITY[item.severity]}`}>
                        <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0">
                                <div className="p-2.5 rounded-xl bg-surface-container-high shrink-0">{ICON[item.type]}</div>
                                <div className="min-w-0">
                                    <h3 className="text-xs font-bold text-on-surface">{item.title}</h3>
                                    <p className="text-xs text-on-surface-variant mt-0.5">{item.description}</p>
                                </div>
                            </div>
                            {item.action.kind === "link" && (
                                <Link href={item.action.href} className={actionButtonClass}>
                                    <span>{item.action.label}</span>
                                    <ChevronRight className="w-3.5 h-3.5 text-primary" aria-hidden />
                                </Link>
                            )}
                        </div>

                        {item.targets && item.targets.length > 0 && (
                            <ul className="flex flex-col gap-1.5">
                                {item.targets.map((target) => (
                                    <li
                                        key={target.reservationId}
                                        className="flex items-center justify-between gap-2 rounded-xl bg-surface-container-lowest/60 border border-surface-container-high pl-3 min-w-0"
                                    >
                                        <span className="text-xs tabular-nums text-on-surface truncate">{target.label}</span>
                                        {item.type === "NO_SHOW_RISK" && (
                                            <span className="flex items-center gap-1.5 shrink-0">
                                                {callFor === target.reservationId && target.phone ? (
                                                    <>
                                                        <a
                                                            href={target.phone.href}
                                                            onClick={() => setCallFor(null)}
                                                            className={`${actionButtonClass} bg-primary/15 border-primary/40 text-primary hover:bg-primary/25 tabular-nums`}
                                                            aria-label={`Połącz z numerem ${target.phone.display}`}
                                                        >
                                                            <Phone className="w-3.5 h-3.5" aria-hidden /> {target.phone.display}
                                                        </a>
                                                        <button type="button" onClick={() => setCallFor(null)} className={actionButtonClass}>
                                                            Anuluj
                                                        </button>
                                                    </>
                                                ) : (
                                                    <>
                                                        {target.phone && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setCallFor(target.reservationId)}
                                                                className={actionButtonClass}
                                                                aria-label={`Zadzwoń: ${target.label}`}
                                                            >
                                                                <Phone className="w-3.5 h-3.5 text-primary" aria-hidden /> Zadzwoń
                                                            </button>
                                                        )}
                                                        {target.clientId && (
                                                            <Link href={`/admin/users/${target.clientId}`} className={actionButtonClass} aria-label={`Profil klienta: ${target.label}`}>
                                                                <UserRound className="w-3.5 h-3.5 text-primary" aria-hidden /> Profil
                                                            </Link>
                                                        )}
                                                    </>
                                                )}
                                            </span>
                                        )}
                                        {item.action.kind === "checkout" && (
                                            <button
                                                type="button"
                                                onClick={() => onCheckout(target.reservationId)}
                                                className={`${actionButtonClass} bg-primary/15 border-primary/40 text-primary hover:bg-primary/25`}
                                                aria-label={`${item.action.label}: ${target.label}`}
                                            >
                                                {item.action.label}
                                            </button>
                                        )}
                                    </li>
                                ))}
                                {item.count > item.targets.length && (
                                    <li className="text-xs text-on-surface-variant px-1">
                                        +{item.count - item.targets.length} w kalendarzu
                                    </li>
                                )}
                            </ul>
                        )}
                    </Card>
                ))}
            </div>
        </section>
    );
}
