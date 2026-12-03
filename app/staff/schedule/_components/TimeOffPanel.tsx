"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Palmtree, X } from "lucide-react";
import { StatusBadge, type StatusTone } from "@/app/admin/_kit/ui/StatusBadge";
import { notify } from "@/lib/ui/notify";
import { formatDate } from "@/lib/format";
import type { TimeOffRequestView, TimeOffStatusValue } from "@/lib/staff/time-off";
import { TIME_OFF_REASON_MAX } from "@/lib/staff/time-off";
import { cancelTimeOffAction, requestTimeOffAction } from "../time-off-actions";
import { BTN_GHOST, BTN_PRIMARY, CARD, FOCUS_RING, SECTION_LABEL } from "../../_lib/ui";

const STATUS: Record<TimeOffStatusValue, { label: string; tone: StatusTone }> = {
    PENDING: { label: "Oczekuje", tone: "warning" },
    APPROVED: { label: "Zaakceptowany", tone: "success" },
    REJECTED: { label: "Odrzucony", tone: "danger" },
    CANCELLED: { label: "Wycofany", tone: "muted" },
};

const FIELD = `w-full min-h-11 pointer-coarse:min-h-14 rounded-xl border border-outline-variant/30 bg-surface-container-high px-3 text-sm text-on-surface ${FOCUS_RING}`;

const formatDay = (k: string) => formatDate(k, "d MMM yyyy");

/** Wniosek urlopowy barbera i historia wniosków. */
export function TimeOffPanel({ requests, today, canRequest }: { requests: TimeOffRequestView[]; today: string; canRequest: boolean }) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");
    const [reason, setReason] = useState("");
    const [error, setError] = useState<string | null>(null);

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
            const res = await requestTimeOffAction({ startDate, endDate: endDate || startDate, reason });
            if (res.error) {
                setError(res.error);
                return;
            }
            notify.success("Wniosek wysłany do akceptacji.");
            setStartDate("");
            setEndDate("");
            setReason("");
            router.refresh();
        });
    };

    const cancel = (id: string) =>
        startTransition(async () => {
            const res = await cancelTimeOffAction(id);
            if (res.error) notify.error(res.error);
            else {
                notify.success("Wniosek wycofany.");
                router.refresh();
            }
        });

    return (
        <section className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]" aria-labelledby="time-off-heading">
            {canRequest && (
                <form onSubmit={submit} className={`${CARD} p-4 space-y-3`} noValidate>
                    <div className="flex items-center gap-2">
                        <Palmtree className="w-5 h-5 text-primary" aria-hidden />
                        <h2 id="time-off-heading" className="font-headline font-bold">
                            Wniosek urlopowy
                        </h2>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <label className="space-y-1 text-sm">
                            <span className="text-on-surface-variant">Od</span>
                            <input type="date" required min={today} value={startDate} onChange={(e) => setStartDate(e.target.value)} className={FIELD} />
                        </label>
                        <label className="space-y-1 text-sm">
                            <span className="text-on-surface-variant">Do</span>
                            <input type="date" min={startDate || today} value={endDate} onChange={(e) => setEndDate(e.target.value)} className={FIELD} />
                        </label>
                    </div>
                    <label className="block space-y-1 text-sm">
                        <span className="text-on-surface-variant">Powód (opcjonalnie)</span>
                        <textarea
                            value={reason}
                            maxLength={TIME_OFF_REASON_MAX}
                            onChange={(e) => setReason(e.target.value)}
                            rows={2}
                            className={`${FIELD} py-2 resize-none`}
                        />
                    </label>
                    {error && (
                        <p role="alert" className="text-sm text-danger-fg">
                            {error}
                        </p>
                    )}
                    <p className="text-xs text-on-surface-variant">Grafik zmieni się dopiero po akceptacji przez administratora.</p>
                    <button type="submit" disabled={isPending || !startDate} className={`${BTN_PRIMARY} w-full`}>
                        {isPending ? "Wysyłanie…" : "Wyślij wniosek"}
                    </button>
                </form>
            )}

            <div className={`${CARD} p-4 space-y-3 min-w-0`}>
                <p className={SECTION_LABEL}>Moje wnioski</p>
                {requests.length === 0 ? (
                    <p className="text-sm text-on-surface-variant py-4">Nie masz jeszcze wniosków urlopowych.</p>
                ) : (
                    <ul className="divide-y divide-outline-variant/20">
                        {requests.map((r) => (
                            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                                <div className="min-w-0">
                                    <p className="font-semibold tabular-nums">
                                        {formatDay(r.startDate)}
                                        {r.endDate !== r.startDate ? ` – ${formatDay(r.endDate)}` : ""}
                                        <span className="text-on-surface-variant font-normal"> · {r.days} {r.days === 1 ? "dzień" : "dni"}</span>
                                    </p>
                                    {r.reason && <p className="text-sm text-on-surface-variant wrap-break-word">{r.reason}</p>}
                                    {r.reviewNote && (
                                        <p className="text-sm text-on-surface-variant wrap-break-word">
                                            Odpowiedź{r.reviewedByName ? ` (${r.reviewedByName})` : ""}: {r.reviewNote}
                                        </p>
                                    )}
                                </div>
                                <div className="flex items-center gap-2">
                                    <StatusBadge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</StatusBadge>
                                    {r.status === "PENDING" && canRequest && (
                                        <button type="button" onClick={() => cancel(r.id)} disabled={isPending} className={BTN_GHOST} aria-label={`Wycofaj wniosek ${r.startDate}`}>
                                            <X className="w-4 h-4" aria-hidden /> Wycofaj
                                        </button>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </section>
    );
}
