"use client";

import { useState } from "react";
import { ArrowLeft, Banknote, CheckCircle2, CreditCard, Smartphone } from "lucide-react";
import type { PosPaymentType } from "@prisma/client";
import { formatPLN } from "@/lib/format";
import { notify } from "@/lib/ui/notify";
import { Spinner } from "@/lib/ui/Spinner";
import { fieldClass } from "@/lib/ui/field-styles";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { CHAIR_TIP_PRESETS } from "@/lib/finance/checkout-totals";
import type { ChairDayAppointment } from "../actions";
import { useChairCheckout } from "./use-chair-checkout";
import { minuteToHHMM } from "../../_lib/day-key";
import { KeyHint } from "../../_lib/KeyHint";
import { BTN_GHOST, BTN_PRIMARY, CARD, FOCUS_RING, PANE, SECTION_LABEL } from "../../_lib/ui";

const METHODS: { id: PosPaymentType; label: string; icon: typeof Banknote }[] = [
    { id: "CASH", label: "Gotówka", icon: Banknote },
    { id: "CARD", label: "Karta", icon: CreditCard },
    { id: "BLIK", label: "BLIK", icon: Smartphone },
];

interface CheckoutPanelProps {
    appointment: ChairDayAppointment;
    onCancel: () => void;
    onDone: (transactionNumber: string | undefined, total: number) => void;
}

const chip = (on: boolean) =>
    `min-h-11 pointer-coarse:min-h-14 px-3 rounded-xl text-sm font-semibold tabular-nums transition-colors ${FOCUS_RING} ${
        on ? "bg-primary text-on-primary" : "bg-surface-container-high text-on-surface border border-outline-variant/30 hover:bg-surface-container-highest"
    }`;

/**
 * Kasa przy fotelu w prawej kolumnie (zamiast karty klienta) — kolejka po lewej pozostaje widoczna.
 * Zakres: zarezerwowane usługi, napiwek, forma płatności. Rabaty nalicza recepcja.
 */
export function CheckoutPanel({ appointment: a, onCancel, onDone }: CheckoutPanelProps) {
    const c = useChairCheckout(a.id);
    const [customTip, setCustomTip] = useState<string | null>(null);
    const prepaid = Boolean(c.details?.servicesPrepaidOnline);

    const finish = async () => {
        const res = await c.submit();
        if (!res.ok) {
            if (!res.busy) notify.error(res.error);
            return;
        }
        onDone(res.transactionNumber, res.total);
    };

    return (
        <section aria-label={`Rozliczenie: ${a.client.fullName}`} className={`${PANE} flex flex-col min-h-0`}>
            <header className="p-4 md:p-5 flex items-center gap-3 border-b border-outline-variant/30">
                <button type="button" onClick={onCancel} className={`${BTN_GHOST} px-3`} aria-label="Wróć do karty klienta" aria-keyshortcuts="Escape">
                    <ArrowLeft className="w-5 h-5" aria-hidden />
                    <KeyHint k="Esc" />
                </button>
                <div className="min-w-0">
                    <h2 className="font-headline text-xl font-bold truncate">Rozliczenie</h2>
                    <p className="text-sm text-on-surface-variant truncate tabular-nums">
                        {a.client.fullName} · {minuteToHHMM(a.startMinute)}–{minuteToHHMM(a.endMinute)}
                    </p>
                </div>
            </header>

            {!c.details ? (
                <div className="flex-1 flex items-center justify-center gap-2 p-8 text-sm text-on-surface-variant">
                    {c.loadError ? (
                        <p role="alert" className="text-danger-fg">{c.loadError}</p>
                    ) : (
                        <>
                            <Spinner size="sm" /> Wczytywanie rachunku…
                        </>
                    )}
                </div>
            ) : (
                <>
                    <div className="custom-scrollbar flex-1 min-h-0 overflow-y-auto p-4 md:p-5 space-y-5">
                        <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <p className={SECTION_LABEL}>Usługi</p>
                                {prepaid && <StatusBadge tone="success">Opłacone online</StatusBadge>}
                            </div>
                            <ul className={`${CARD} divide-y divide-outline-variant/30`}>
                                {c.details.reservation.services.map((s) => (
                                    <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                                        <span className="min-w-0 truncate">{s.name}</span>
                                        <span className={`shrink-0 tabular-nums ${prepaid ? "text-on-surface-variant line-through" : ""}`}>{formatPLN(s.price)}</span>
                                    </li>
                                ))}
                            </ul>
                            {prepaid && (
                                <p className="text-xs text-on-surface-variant">
                                    {c.details.servicesDue > 0
                                        ? `Opłacono online ${formatPLN(c.details.prepaidOnlineAmount)}. Po zmianie usług pobierasz dopłatę ${formatPLN(c.details.servicesDue)} i napiwek.`
                                        : "Usługi są już opłacone — pobierasz tylko napiwek."}
                                </p>
                            )}
                        </div>

                        <fieldset className="space-y-2">
                            <legend className={SECTION_LABEL}>Napiwek</legend>
                            <div className="grid grid-cols-5 gap-2">
                                {CHAIR_TIP_PRESETS.map((t) => (
                                    <button
                                        key={t}
                                        type="button"
                                        aria-pressed={customTip === null && c.tip === t}
                                        onClick={() => {
                                            setCustomTip(null);
                                            c.setTip(t);
                                        }}
                                        className={chip(customTip === null && c.tip === t)}
                                    >
                                        {t === 0 ? "Brak" : `+${t} zł`}
                                    </button>
                                ))}
                                <button type="button" aria-pressed={customTip !== null} onClick={() => setCustomTip(String(c.tip || ""))} className={chip(customTip !== null)}>
                                    Inny
                                </button>
                            </div>
                            {customTip !== null && (
                                <label className="block">
                                    <span className="sr-only">Kwota napiwku (zł)</span>
                                    <input
                                        type="number"
                                        inputMode="decimal"
                                        min={0}
                                        step="1"
                                        autoFocus
                                        value={customTip}
                                        onChange={(e) => {
                                            setCustomTip(e.target.value);
                                            c.setTip(Number(e.target.value) || 0);
                                        }}
                                        placeholder="Kwota napiwku w zł"
                                        className={fieldClass({ className: "tabular-nums text-base" })}
                                    />
                                </label>
                            )}
                        </fieldset>

                        {c.totals && c.totals.total > 0 && (
                            <fieldset className="space-y-2">
                                <legend className={SECTION_LABEL}>Płatność</legend>
                                <div role="radiogroup" aria-label="Forma płatności" className="grid grid-cols-3 gap-2">
                                    {METHODS.map((m) => {
                                        const on = c.method === m.id;
                                        const Icon = m.icon;
                                        return (
                                            <button
                                                key={m.id}
                                                type="button"
                                                role="radio"
                                                aria-checked={on}
                                                onClick={() => c.setMethod(m.id)}
                                                className={`min-h-14 rounded-xl flex flex-col items-center justify-center gap-1 text-sm font-semibold transition-colors ${FOCUS_RING} ${
                                                    on ? "bg-primary text-on-primary shadow-md shadow-primary/20" : "bg-surface-container-high text-on-surface border border-outline-variant/30 hover:bg-surface-container-highest"
                                                }`}
                                            >
                                                <Icon className="w-5 h-5" aria-hidden />
                                                {m.label}
                                            </button>
                                        );
                                    })}
                                </div>
                            </fieldset>
                        )}

                        {c.details.hasLegacyProductLines && (
                            <p role="alert" className="text-sm text-warning-fg rounded-xl border border-warning-border bg-warning-bg p-3">
                                Rachunek zawiera dawną sprzedaż kosmetyków — korektę zrobi recepcja w Transakcjach.
                            </p>
                        )}
                        {c.details.existingTransaction && (
                            <p className="text-xs text-on-surface-variant">Rachunek {c.details.existingTransaction.number} zostanie zaktualizowany.</p>
                        )}
                    </div>

                    <footer className="p-4 md:p-5 border-t border-outline-variant/30 bg-surface-container-low rounded-b-2xl space-y-3">
                        {c.totals && (
                            <dl className="space-y-1 text-sm">
                                <div className="flex justify-between gap-2">
                                    <dt className="text-on-surface-variant">Usługi</dt>
                                    <dd className="tabular-nums">{formatPLN(c.totals.servicesSubtotal)}</dd>
                                </div>
                                {c.totals.tip > 0 && (
                                    <div className="flex justify-between gap-2">
                                        <dt className="text-on-surface-variant">Napiwek</dt>
                                        <dd className="tabular-nums">+{formatPLN(c.totals.tip)}</dd>
                                    </div>
                                )}
                                <div className="flex justify-between items-baseline gap-2 pt-1">
                                    <dt className="font-semibold">Do zapłaty</dt>
                                    <dd className="font-headline text-2xl font-black text-primary tabular-nums">{formatPLN(c.totals.total)}</dd>
                                </div>
                            </dl>
                        )}
                        <button type="button" onClick={finish} disabled={!c.totals || c.submitting || c.details?.hasLegacyProductLines} className={`${BTN_PRIMARY} w-full`}>
                            {c.submitting ? <Spinner size="sm" /> : <CheckCircle2 className="w-5 h-5" aria-hidden />}
                            Rozlicz i zakończ
                        </button>
                    </footer>
                </>
            )}
        </section>
    );
}
