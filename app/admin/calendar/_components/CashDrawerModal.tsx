"use client";

import { useEffect, useState, useTransition } from "react";
import { Banknote, Lock, Loader2, ShieldCheck } from "lucide-react";
import { Modal } from "@/lib/ui/Modal";
import { Spinner } from "@/lib/ui/Spinner";
import { notify } from "@/lib/ui/notify";
import { formatDateTime, formatPLN } from "@/lib/format";
import {
    closeFrontDeskShiftAction,
    getFrontDeskCashDrawerAction,
    type FrontDeskCashDrawerStatus,
} from "../cash-drawer-actions";

interface CashDrawerModalProps {
    isOpen: boolean;
    onClose: () => void;
}

/**
 * Zamknięcie zmiany kasowej z recepcji (blind count).
 * Recepcja wpisuje wyłącznie policzoną gotówkę; kwota oczekiwana i różnica są widoczne
 * tylko dla osób z VIEW_FINANCES. Historia zamknięć pozostaje w Raportach.
 */
export function CashDrawerModal({ isOpen, onClose }: CashDrawerModalProps) {
    const [status, setStatus] = useState<FrontDeskCashDrawerStatus | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [countedCash, setCountedCash] = useState("");
    const [notes, setNotes] = useState("");
    const [isPending, startTransition] = useTransition();

    useEffect(() => {
        let alive = true;
        getFrontDeskCashDrawerAction()
            .then((res) => alive && setStatus(res))
            .catch(() => alive && notify.error("Nie udało się pobrać stanu kasetki."))
            .finally(() => alive && setIsLoading(false));
        return () => {
            alive = false;
        };
    }, []);

    const counted = Number(countedCash.replace(",", "."));
    const isValid = countedCash.trim() !== "" && Number.isFinite(counted) && counted >= 0;

    const handleClose = () => {
        if (!isValid) return;
        startTransition(async () => {
            const res = await closeFrontDeskShiftAction({ countedCash: counted, notes: notes.trim() || undefined });
            if (res.error) {
                notify.error(res.error);
                return;
            }
            if (res.difference !== undefined) {
                const diff = res.difference;
                const label = diff === 0 ? "kasa się zgadza" : diff > 0 ? `nadwyżka ${formatPLN(diff)}` : `manko ${formatPLN(Math.abs(diff))}`;
                notify.success(`Zmiana zamknięta – ${label}.`);
            } else {
                notify.success("Zmiana zamknięta. Raport rozliczenia trafił do managera.");
            }
            onClose();
        });
    };

    return (
        <Modal guardUnsavedChanges
            isOpen={isOpen}
            onClose={onClose}
            title="Zamknięcie zmiany kasowej"
            subtitle="Policz gotówkę w kasetce i wpisz kwotę"
            icon={<Banknote className="w-5 h-5 text-primary" />}
            size="sm"
            closeOnClickOutside={!isPending}
            closeOnEsc={!isPending}
            footer={
                <div className="flex items-center justify-end gap-2 w-full">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isPending}
                        className="min-h-11 px-4 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        Anuluj
                    </button>
                    <button
                        type="button"
                        onClick={handleClose}
                        disabled={!isValid || isPending || isLoading}
                        className="min-h-11 px-5 rounded-xl bg-primary hover:bg-primary-hover text-on-primary text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-container"
                    >
                        {isPending ? <Spinner size="sm" variant="current" /> : <Lock className="w-4 h-4" />}
                        <span>Zamknij zmianę</span>
                    </button>
                </div>
            }
        >
            {isLoading || !status ? (
                <div className="py-10 flex items-center justify-center text-on-surface-variant">
                    <Loader2 className="w-6 h-6 animate-spin text-primary" aria-label="Ładowanie" />
                </div>
            ) : (
                <div className="flex flex-col gap-4">
                    <dl className="grid grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-surface-container-high/40 border border-surface-container-high">
                            <dt className="text-on-surface-variant">Zmiana od</dt>
                            <dd className="font-semibold text-on-surface mt-0.5">{formatDateTime(status.shiftStartedAt)}</dd>
                        </div>
                        <div className="p-3 rounded-xl bg-surface-container-high/40 border border-surface-container-high">
                            <dt className="text-on-surface-variant">Operacje gotówkowe</dt>
                            <dd className="font-semibold text-on-surface mt-0.5">{status.cashPaymentsCount}</dd>
                        </div>
                        {status.canViewExpected && (
                            <>
                                <div className="p-3 rounded-xl bg-surface-container-high/40 border border-surface-container-high">
                                    <dt className="text-on-surface-variant">Gotówka początkowa</dt>
                                    <dd className="font-semibold text-on-surface mt-0.5">{formatPLN(status.openingCash ?? 0)}</dd>
                                </div>
                                <div className="p-3 rounded-xl bg-primary/10 border border-primary/30">
                                    <dt className="text-on-surface-variant">Oczekiwana w kasetce</dt>
                                    <dd className="font-bold text-primary mt-0.5">{formatPLN(status.expectedCash ?? 0)}</dd>
                                </div>
                            </>
                        )}
                    </dl>

                    {!status.canViewExpected && (
                        <p className="flex items-start gap-2 text-xs text-on-surface-variant">
                            <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
                            <span>Liczenie na ślepo: kwota oczekiwana i ewentualna różnica trafią bezpośrednio do managera.</span>
                        </p>
                    )}

                    <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-semibold text-on-surface">Policzona gotówka (zł)</span>
                        <input
                            type="text"
                            inputMode="decimal"
                            autoFocus
                            value={countedCash}
                            onChange={(e) => setCountedCash(e.target.value.replace(/[^\d.,]/g, ""))}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") handleClose();
                            }}
                            placeholder="np. 845,50"
                            className="min-h-11 w-full bg-surface-container-lowest border border-surface-container-high rounded-xl px-3 text-base tabular-nums text-on-surface outline-none focus-visible:ring-2 focus-visible:ring-primary focus:border-primary"
                        />
                    </label>

                    <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-semibold text-on-surface">Uwagi (opcjonalnie)</span>
                        <input
                            type="text"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="np. wypłata do sejfu 500 zł"
                            className="min-h-11 w-full bg-surface-container-lowest border border-surface-container-high rounded-xl px-3 text-xs text-on-surface outline-none focus-visible:ring-2 focus-visible:ring-primary focus:border-primary"
                        />
                    </label>

                    {status.lastClose && (
                        <p className="text-xs text-on-surface-variant">
                            Ostatnie zamknięcie: {formatDateTime(status.lastClose.closedAt)} ({status.lastClose.closedByName})
                            {status.lastClose.difference !== undefined && status.lastClose.difference !== 0 && (
                                <> · różnica {formatPLN(status.lastClose.difference)}</>
                            )}
                        </p>
                    )}
                </div>
            )}
        </Modal>
    );
}
