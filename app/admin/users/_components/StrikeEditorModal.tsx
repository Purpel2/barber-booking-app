"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Minus, Plus, RotateCcw, ShieldAlert } from "lucide-react";
import { Modal } from "@/app/admin/_kit/ui";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { Textarea } from "@/app/admin/_kit/ui/Textarea";
import { notify } from "@/lib/ui/notify";
import { noShowTone } from "@/lib/ui/status-tones";
import { planStrikeAdjustment, type StrikeOp } from "@/lib/reservations/strike-adjust";
import { adjustStrikesAction, getStrikeEditorAction, type StrikeEditorData } from "../strike-actions";

const dt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const btn =
    "min-h-11 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

const OPS: { op: StrikeOp; label: string; icon: typeof Plus }[] = [
    { op: "REMOVE", label: "Usuń jedno", icon: Minus },
    { op: "ADD", label: "Dodaj ostrzeżenie", icon: Plus },
    { op: "CLEAR", label: "Wyczyść wszystkie", icon: RotateCcw },
];

/**
 * Edycja ostrzeżeń za nieobecność: historia ostrzeżeń, korekta z wymaganym powodem
 * (zapis NO_SHOW_STRIKE_* w dzienniku) i podgląd odblokowania lub blokady konta.
 */
export function StrikeEditorModal({
    userId,
    onClose,
    onChanged,
}: {
    userId: string | null;
    onClose: () => void;
    onChanged: (state: { count: number; isBlocked: boolean }) => void;
}) {
    const [data, setData] = useState<StrikeEditorData | null>(null);
    const [loadedFor, setLoadedFor] = useState<string | null>(null);
    const [op, setOp] = useState<StrikeOp | null>(null);
    const [reason, setReason] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();

    if (userId !== loadedFor) {
        setLoadedFor(userId);
        setData(null);
        setOp(null);
        setReason("");
        setError(null);
    }

    useEffect(() => {
        if (!userId) return;
        let alive = true;
        getStrikeEditorAction(userId).then((res) => {
            if (!alive) return;
            if ("error" in res) setError(res.error);
            else setData(res);
        });
        return () => {
            alive = false;
        };
    }, [userId]);

    if (!userId) return null;

    const plan = data && op ? planStrikeAdjustment({ op, count: data.count, isBlocked: data.isBlocked, maxStrikes: data.maxStrikes, autoUnblock: data.autoUnblock }) : null;
    const save = () => {
        if (!op) return;
        setError(null);
        startTransition(async () => {
            const res = await adjustStrikesAction(userId, op, reason);
            if (res.error) return setError(res.error);
            notify.success(`Ostrzeżenia: ${res.count}/${data?.maxStrikes ?? 3}${res.isBlocked ? " · konto zablokowane" : ""}.`);
            onChanged({ count: res.count ?? 0, isBlocked: Boolean(res.isBlocked) });
            onClose();
        });
    };

    return (
        <Modal
            isOpen
            onClose={() => !isPending && onClose()}
            size="lg"
            icon={<ShieldAlert className="w-5 h-5 text-primary" aria-hidden />}
            title="Edytuj ostrzeżenia"
            subtitle={data ? data.fullName : "Wczytywanie…"}
            footer={
                <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`} onClick={onClose} disabled={isPending}>
                        Anuluj
                    </button>
                    <button
                        type="button"
                        className={`${btn} ${op === "CLEAR" ? "border border-danger-border text-danger-fg hover:bg-danger/10" : "bg-primary text-on-primary"}`}
                        onClick={save}
                        disabled={isPending || !op || reason.trim().length < 3}
                    >
                        Zapisz zmianę
                    </button>
                </div>
            }
        >
            {!data ? (
                <p className="text-sm text-on-surface-variant" aria-live="polite">
                    {error ?? "Wczytywanie historii…"}
                </p>
            ) : (
                <div className="space-y-5">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                        <StatusBadge tone={noShowTone(data.count, data.maxStrikes)} className="tabular-nums">
                            {data.count}/{data.maxStrikes}
                        </StatusBadge>
                        {data.lastNoShowAt && data.count > 0 && (
                            <span className="text-on-surface-variant">
                                Wygasają {data.expirationDays} dni po ostatnim: {dt.format(new Date(new Date(data.lastNoShowAt).getTime() + data.expirationDays * 86_400_000)).split(",")[0]}
                            </span>
                        )}
                        {data.bypass && <StatusBadge tone="warning">Klient zaufany</StatusBadge>}
                        {data.isBlocked && <StatusBadge tone="danger">Zablokowany</StatusBadge>}
                        <span className="text-on-surface-variant">Odwołania po terminie: {data.lateCancelCount}</span>
                    </div>

                    <fieldset>
                        <legend className="text-xs font-bold text-on-surface mb-2">Zmiana</legend>
                        <div role="radiogroup" aria-label="Rodzaj zmiany" className="flex flex-wrap gap-2">
                            {OPS.map((o) => {
                                const disabled = (o.op !== "ADD" && data.count === 0) || isPending;
                                const on = op === o.op;
                                return (
                                    <button
                                        key={o.op}
                                        type="button"
                                        role="radio"
                                        aria-checked={on}
                                        disabled={disabled}
                                        onClick={() => setOp(o.op)}
                                        className={`${btn} border ${on ? "bg-primary text-on-primary border-primary" : "bg-surface-input border-surface-container-high text-on-surface"}`}
                                    >
                                        <o.icon className="w-4 h-4" aria-hidden /> {o.label}
                                    </button>
                                );
                            })}
                        </div>
                        {plan && (
                            <p className="mt-2 text-xs text-on-surface-variant" role="status">
                                Po zapisie: <strong className="text-on-surface tabular-nums">{plan.count}/{data.maxStrikes}</strong>
                                {plan.willUnblock && " · konto zostanie odblokowane"}
                                {plan.willBlock && " · konto zostanie zablokowane"}
                            </p>
                        )}
                    </fieldset>

                    <label className="block space-y-1">
                        <span className="text-xs font-bold text-on-surface">Powód (wymagany, trafia do dziennika zdarzeń)</span>
                        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={300} />
                    </label>
                    {error && (
                        <p role="alert" className="text-sm text-danger-fg">
                            {error}
                        </p>
                    )}

                    <section aria-labelledby="strike-history-h">
                        <h3 id="strike-history-h" className="text-xs font-bold text-on-surface mb-2">
                            Historia
                        </h3>
                        {data.history.length === 0 ? (
                            <p className="text-xs text-on-surface-variant">Brak zdarzeń.</p>
                        ) : (
                            <ul className="divide-y divide-surface-container-high rounded-xl border border-surface-container-high max-h-72 overflow-y-auto">
                                {data.history.map((h) => (
                                    <li key={h.id} className="px-3 py-2 text-xs flex flex-wrap items-baseline justify-between gap-2">
                                        <span className="min-w-0">
                                            <span className="font-semibold text-on-surface">{h.label}</span>
                                            {h.reason && <span className="block text-on-surface-variant wrap-break-word">{h.reason}</span>}
                                        </span>
                                        <span className="text-on-surface-variant tabular-nums shrink-0">
                                            {dt.format(new Date(h.at))}
                                            {h.actorName ? ` · ${h.actorName}` : ""}
                                            {h.reservationId && (
                                                <Link href={`/admin/reservations`} className="ml-2 text-primary hover:underline">
                                                    wizyta
                                                </Link>
                                            )}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
            )}
        </Modal>
    );
}
