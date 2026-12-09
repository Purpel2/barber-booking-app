"use client";

import { useState, useTransition } from "react";
import type { PosPaymentType } from "@prisma/client";
import { Banknote, Coins, CreditCard, MessageSquareWarning, Smartphone } from "lucide-react";
import { Modal } from "@/app/admin/_kit/ui/Modal";
import { notify } from "@/lib/ui/notify";
import { fieldClass } from "@/lib/ui/field-styles";
import { addLateTipAction, requestCheckoutCorrectionAction, type ChairDayAppointment } from "../actions";
import { BTN_GHOST, BTN_PRIMARY, BTN_SECONDARY, FOCUS_RING, SECTION_LABEL } from "../../_lib/ui";

const TIP_PRESETS = [5, 10, 20] as const;
const METHODS: { id: PosPaymentType; label: string; icon: typeof Banknote }[] = [
    { id: "CASH", label: "Gotówka", icon: Banknote },
    { id: "CARD", label: "Karta", icon: CreditCard },
    { id: "BLIK", label: "BLIK", icon: Smartphone },
];

const chip = (on: boolean) =>
    `min-h-11 pointer-coarse:min-h-14 px-3 rounded-xl text-sm font-semibold tabular-nums transition-colors ${FOCUS_RING} ${
        on ? "bg-primary text-on-primary" : "bg-surface-container-high text-on-surface border border-outline-variant/30 hover:bg-surface-container-highest"
    }`;

/**
 * Akcje rozliczonej wizyty przy fotelu: napiwek dopisany po rozliczeniu (w dniu wizyty) i zgłoszenie korekty do administratora.
 * @param appointment - Rozliczona wizyta.
 * @param isToday - Czy to dzisiejszy dzień (napiwek tylko w dniu wizyty).
 * @param onChanged - Odświeżenie widoku po zapisie.
 */
export function CompletedVisitActions({ appointment: a, isToday, onChanged }: { appointment: ChairDayAppointment; isToday: boolean; onChanged: () => void }) {
    const [dialog, setDialog] = useState<"tip" | "correction" | null>(null);
    const [tip, setTip] = useState("");
    const [method, setMethod] = useState<PosPaymentType>("CASH");
    const [message, setMessage] = useState("");
    const [isPending, startTransition] = useTransition();

    const close = () => {
        setDialog(null);
        setTip("");
        setMessage("");
    };

    const saveTip = () =>
        startTransition(async () => {
            const res = await addLateTipAction(a.id, Number(tip), method);
            if (!res.success) return void notify.error(res.error || "Nie udało się zapisać napiwku.");
            notify.success(`Napiwek zapisany${res.transactionNumber ? ` · ${res.transactionNumber}` : ""}.`);
            close();
            onChanged();
        });

    const sendCorrection = () =>
        startTransition(async () => {
            const res = await requestCheckoutCorrectionAction(a.id, message);
            if (!res.success) return void notify.error(res.error || "Nie udało się wysłać zgłoszenia.");
            notify.success("Zgłoszenie wysłane do administratora.");
            close();
        });

    return (
        <>
            {isToday && (
                <button type="button" className={BTN_SECONDARY} onClick={() => setDialog("tip")} disabled={isPending}>
                    <Coins className="w-5 h-5 text-primary" aria-hidden /> Dodaj napiwek
                </button>
            )}
            <button type="button" className={BTN_GHOST} onClick={() => setDialog("correction")} disabled={isPending}>
                <MessageSquareWarning className="w-4 h-4" aria-hidden /> Zgłoś korektę
            </button>

            <Modal
                isOpen={dialog === "tip"}
                onClose={close}
                title="Napiwek po rozliczeniu"
                description={`${a.client.fullName} · zapisze się jako osobna transakcja.`}
                size="sm"
                footer={
                    <div className="flex justify-end gap-2 w-full">
                        <button type="button" className={BTN_GHOST} onClick={close}>Anuluj</button>
                        <button type="button" className={BTN_PRIMARY} onClick={saveTip} disabled={isPending || !(Number(tip) >= 1)}>
                            Zapisz napiwek
                        </button>
                    </div>
                }
            >
                <div className="space-y-4">
                    <fieldset className="space-y-2">
                        <legend className={SECTION_LABEL}>Kwota</legend>
                        <div className="grid grid-cols-3 gap-2">
                            {TIP_PRESETS.map((t) => (
                                <button key={t} type="button" aria-pressed={Number(tip) === t} onClick={() => setTip(String(t))} className={chip(Number(tip) === t)}>
                                    +{t} zł
                                </button>
                            ))}
                        </div>
                        <label className="block">
                            <span className="sr-only">Inna kwota napiwku (zł)</span>
                            <input
                                type="number"
                                inputMode="decimal"
                                min={1}
                                step="1"
                                value={tip}
                                onChange={(e) => setTip(e.target.value)}
                                placeholder="Inna kwota w zł"
                                className={fieldClass({ className: "tabular-nums text-base" })}
                            />
                        </label>
                    </fieldset>
                    <div role="radiogroup" aria-label="Forma płatności" className="grid grid-cols-3 gap-2">
                        {METHODS.map((m) => {
                            const Icon = m.icon;
                            return (
                                <button
                                    key={m.id}
                                    type="button"
                                    role="radio"
                                    aria-checked={method === m.id}
                                    onClick={() => setMethod(m.id)}
                                    className={`${chip(method === m.id)} flex flex-col items-center justify-center gap-1`}
                                >
                                    <Icon className="w-5 h-5" aria-hidden />
                                    {m.label}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </Modal>

            <Modal
                isOpen={dialog === "correction"}
                onClose={close}
                title="Zgłoś korektę rozliczenia"
                description="Administrator dostanie powiadomienie i poprawi rachunek w panelu."
                size="sm"
                footer={
                    <div className="flex justify-end gap-2 w-full">
                        <button type="button" className={BTN_GHOST} onClick={close}>Anuluj</button>
                        <button type="button" className={BTN_PRIMARY} onClick={sendCorrection} disabled={isPending || message.trim().length < 5}>
                            Wyślij zgłoszenie
                        </button>
                    </div>
                }
            >
                <label className="block space-y-2">
                    <span className={SECTION_LABEL}>Co trzeba poprawić?</span>
                    <textarea
                        rows={4}
                        maxLength={500}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="Np. klient brał też brodę, miało być 80 zł"
                        className={fieldClass({ className: "text-base" })}
                    />
                </label>
            </Modal>
        </>
    );
}
