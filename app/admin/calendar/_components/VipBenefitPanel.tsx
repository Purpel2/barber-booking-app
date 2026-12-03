"use client";

import { useEffect, useState, useTransition } from "react";
import { Crown, Loader2, ShieldAlert, Undo2 } from "lucide-react";
import { formatPLN } from "@/lib/format";
import { notify } from "@/lib/ui/notify";
import { VIP_BENEFIT_LABEL, validateOverLimitReason } from "@/lib/membership/vip-benefit";
import { applyVipBenefitAction, getVipVisitStatusAction, revertVipBenefitAction, type VipVisitStatus } from "../vip-actions";

/**
 * Saldo pakietu VIP klienta i rozliczenie tej wizyty z pakietu (szczegóły wizyty, kasa).
 * Recepcja widzi, ile darmowych wizyt / odświeżeń zostało w bieżącym okresie, i jednym kliknięciem je zdejmuje.
 */
export function VipBenefitPanel({ reservationId, onChanged }: { reservationId: string; onChanged?: () => void }) {
    const [status, setStatus] = useState<VipVisitStatus | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loadedFor, setLoadedFor] = useState<string | null>(null);
    const [version, setVersion] = useState(0);
    const [forcing, setForcing] = useState(false);
    const [forceReason, setForceReason] = useState("");
    const [isPending, startTransition] = useTransition();

    if (loadedFor !== `${reservationId}:${version}`) {
        setLoadedFor(`${reservationId}:${version}`);
        setError(null);
        setForcing(false);
        setForceReason("");
    }

    useEffect(() => {
        let alive = true;
        getVipVisitStatusAction(reservationId).then((res) => {
            if (!alive) return;
            if ("error" in res) setError(res.error);
            else setStatus(res);
        });
        return () => {
            alive = false;
        };
    }, [reservationId, version]);

    if (error) return null;
    if (!status) {
        return (
            <div className="rounded-2xl border border-surface-container-high p-3 text-xs text-on-surface-variant inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Sprawdzam pakiet VIP…
            </div>
        );
    }
    if (!status.isVip) return null;

    const run = (fn: () => Promise<{ success?: boolean; error?: string }>, ok: string) =>
        startTransition(async () => {
            const res = await fn();
            if (res.error) return void notify.error(res.error);
            notify.success(ok);
            setVersion((v) => v + 1);
            onChanged?.();
        });

    const btn = "min-h-11 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

    return (
        <section aria-label="Pakiet VIP" data-testid="vip-benefit-panel" className="rounded-2xl border border-primary/40 bg-primary/10 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-on-surface inline-flex items-center gap-1.5">
                    <Crown className="w-4 h-4 text-primary" aria-hidden /> {status.planName ?? "Pakiet VIP"}
                </p>
                <p className="text-xs text-on-surface tabular-nums" data-testid="vip-balance">
                    Wizyty {status.fullUsed}/{status.fullTotal} · Odświeżenia {status.refreshUsed}/{status.refreshTotal}
                    <span className="text-on-surface-variant"> w tym okresie</span>
                </p>
            </div>

            {status.applied ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-success-fg">Rozliczona z pakietu: {VIP_BENEFIT_LABEL[status.applied.type]}</p>
                    {!status.lockedReason && (
                        <button type="button" disabled={isPending} onClick={() => run(() => revertVipBenefitAction(reservationId), "Cofnięto rozliczenie z pakietu VIP.")} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                            <Undo2 className="w-4 h-4" aria-hidden /> Cofnij
                        </button>
                    )}
                </div>
            ) : status.proposal && "error" in status.proposal ? (
                <div className="space-y-2">
                    <p className="text-xs text-on-surface-variant">{status.proposal.error}</p>
                    {status.overLimit && !status.lockedReason && !forcing && (
                        <button type="button" onClick={() => setForcing(true)} className={`${btn} bg-surface-input border border-warning-border text-warning-fg hover:bg-warning-bg`}>
                            <ShieldAlert className="w-4 h-4" aria-hidden /> Wymuś rozliczenie ponad limit
                        </button>
                    )}
                    {status.overLimit && forcing && (
                        <form
                            className="rounded-xl border border-warning-border bg-warning-bg p-3 space-y-2"
                            data-testid="vip-over-limit-form"
                            onSubmit={(e) => {
                                e.preventDefault();
                                const v = validateOverLimitReason(forceReason);
                                if ("error" in v) return void notify.error(v.error);
                                run(() => applyVipBenefitAction(reservationId, { overLimit: true, reason: v.reason }), "Wizyta rozliczona z pakietu ponad limit (zapisano w dzienniku zdarzeń).");
                            }}
                        >
                            <p className="text-xs text-warning-fg">
                                {VIP_BENEFIT_LABEL[status.overLimit.type]} ponad limit: <strong>{status.overLimit.serviceName}</strong> (zamiast {formatPLN(status.overLimit.amount)} — 0 zł).
                            </p>
                            <p className="text-xs font-bold text-warning-fg tabular-nums" data-testid="vip-over-limit-counter">
                                Stan po rozliczeniu:{" "}
                                {status.overLimit.type === "REFRESH_SERVICE"
                                    ? `Odświeżenia ${status.refreshUsed + 1}/${status.refreshTotal}`
                                    : `Wizyty ${status.fullUsed + 1}/${status.fullTotal}`}{" "}
                                — ponad limit pakietu, zapis w dzienniku zdarzeń.
                            </p>
                            <label className="block text-xs font-bold text-on-surface">
                                Powód (zapisywany w dzienniku zdarzeń)
                                <input
                                    value={forceReason}
                                    onChange={(e) => setForceReason(e.target.value)}
                                    maxLength={200}
                                    placeholder="np. decyzja właściciela, reklamacja"
                                    className="mt-1 w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 outline-none font-normal"
                                />
                            </label>
                            <div className="flex flex-wrap justify-end gap-2">
                                <button type="button" onClick={() => setForcing(false)} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                                    Anuluj
                                </button>
                                <button type="submit" disabled={isPending || forceReason.trim().length < 5} className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}>
                                    <Crown className="w-4 h-4" aria-hidden /> Rozlicz ponad limit
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            ) : status.proposal ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-on-surface">
                        {VIP_BENEFIT_LABEL[status.proposal.type]}: <strong>{status.proposal.serviceName}</strong> (zamiast {formatPLN(status.proposal.amount)} — 0 zł)
                        {status.proposal.fallbackToFull && <span className="text-on-surface-variant"> · brak odświeżeń, zdejmie pełną wizytę</span>}
                    </p>
                    <button
                        type="button"
                        disabled={isPending || Boolean(status.lockedReason)}
                        onClick={() => run(() => applyVipBenefitAction(reservationId), "Wizyta rozliczona z pakietu VIP.")}
                        className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}
                    >
                        <Crown className="w-4 h-4" aria-hidden /> Rozlicz z pakietu
                    </button>
                </div>
            ) : null}
            {status.lockedReason && <p className="text-xs text-on-surface-variant">{status.lockedReason}</p>}
        </section>
    );
}
