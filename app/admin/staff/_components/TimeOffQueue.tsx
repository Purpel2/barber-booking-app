"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, Palmtree, X } from "lucide-react";
import { Modal } from "@/app/admin/_kit/ui";
import { StatusBadge, type StatusTone } from "@/app/admin/_kit/ui/StatusBadge";
import { Textarea } from "@/app/admin/_kit/ui/Textarea";
import { notify } from "@/lib/ui/notify";
import type { TimeOffRequestView, TimeOffStatusValue } from "@/lib/staff/time-off";
import type { ExceptionCollisionItem } from "../exception-actions";
import { approveTimeOffAction, previewTimeOffAction, rejectTimeOffAction } from "../time-off-actions";

const STATUS: Record<TimeOffStatusValue, { label: string; tone: StatusTone }> = {
    PENDING: { label: "Oczekuje", tone: "warning" },
    APPROVED: { label: "Zaakceptowany", tone: "success" },
    REJECTED: { label: "Odrzucony", tone: "danger" },
    CANCELLED: { label: "Wycofany", tone: "muted" },
};

const BTN = "min-h-11 px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const BTN_PRIMARY = `${BTN} bg-primary text-on-primary hover:bg-primary-hover active:scale-[0.98]`;
const BTN_SECONDARY = `${BTN} bg-surface-input border border-surface-container-high text-on-surface hover:bg-surface-container-high`;
const BTN_DANGER = `${BTN} border border-danger-border text-danger-fg hover:bg-danger/10`;

type Review = { request: TimeOffRequestView; mode: "approve" | "reject"; collisions: ExceptionCollisionItem[] | null };

/** Kolejka wniosków urlopowych z podglądem kolizji przed akceptacją. */
export function TimeOffQueue({ requests }: { requests: TimeOffRequestView[] }) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const [review, setReview] = useState<Review | null>(null);
    const [note, setNote] = useState("");
    const [error, setError] = useState<string | null>(null);

    const pending = requests.filter((r) => r.status === "PENDING");
    const history = requests.filter((r) => r.status !== "PENDING");

    const open = (request: TimeOffRequestView, mode: Review["mode"]) => {
        setNote("");
        setError(null);
        setReview({ request, mode, collisions: null });
        if (mode === "approve") {
            startTransition(async () => {
                const res = await previewTimeOffAction(request.id);
                if (res.error) setError(res.error);
                setReview({ request, mode, collisions: res.collisions ?? [] });
            });
        }
    };

    const confirm = () => {
        if (!review) return;
        setError(null);
        startTransition(async () => {
            let collisions = 0;
            if (review.mode === "approve") {
                const res = await approveTimeOffAction(review.request.id, note);
                if (res.error) return setError(res.error);
                collisions = res.collisions?.length ?? 0;
            } else {
                const res = await rejectTimeOffAction(review.request.id, note);
                if (res.error) return setError(res.error);
            }
            notify.success(
                review.mode === "approve"
                    ? collisions > 0
                        ? `Urlop dodany do grafiku. ${collisions} wizyt wymaga przeniesienia lub powiadomienia klienta (zakładka Wyjątki).`
                        : "Urlop dodany do grafiku."
                    : "Wniosek odrzucony."
            );
            setReview(null);
            router.refresh();
        });
    };

    const renderRow = (r: TimeOffRequestView, actions: boolean) => (
        <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-surface-container-high bg-surface-input p-3">
            <div className="min-w-0">
                <p className="text-sm font-bold text-on-surface">{r.barberName}</p>
                <p className="text-xs text-on-surface-variant tabular-nums">
                    {r.startDate}
                    {r.endDate !== r.startDate ? ` – ${r.endDate}` : ""} · {r.days} {r.days === 1 ? "dzień" : "dni"}
                </p>
                {r.reason && <p className="text-xs text-on-surface-variant wrap-break-word">{r.reason}</p>}
                {!actions && r.reviewNote && <p className="text-xs text-on-surface-variant wrap-break-word">Uwagi: {r.reviewNote}</p>}
            </div>
            {actions ? (
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={BTN_DANGER} onClick={() => open(r, "reject")} disabled={isPending}>
                        <X className="w-4 h-4" aria-hidden /> Odrzuć
                    </button>
                    <button type="button" className={BTN_PRIMARY} onClick={() => open(r, "approve")} disabled={isPending}>
                        <Check className="w-4 h-4" aria-hidden /> Sprawdź i zaakceptuj
                    </button>
                </div>
            ) : (
                <StatusBadge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</StatusBadge>
            )}
        </li>
    );

    const collisions = review ? review.collisions : null;
    return (
        <section className="rounded-2xl border border-surface-container-high bg-surface-container p-4 space-y-4">
            <div>
                <h2 className="text-sm font-bold text-on-surface">Do rozpatrzenia ({pending.length})</h2>
                {pending.length === 0 ? (
                    <p className="text-xs text-on-surface-variant text-center py-6">Brak oczekujących wniosków.</p>
                ) : (
                    <ul className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-2">{pending.map((r) => renderRow(r, true))}</ul>
                )}
            </div>
            {history.length > 0 && (
                <div>
                    <h2 className="text-sm font-bold text-on-surface">Historia</h2>
                    <ul className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-2">{history.map((r) => renderRow(r, false))}</ul>
                </div>
            )}

            {review && (
                <Modal
                    isOpen
                    onClose={() => !isPending && setReview(null)}
                    size="lg"
                    icon={<Palmtree className="w-5 h-5 text-primary" aria-hidden />}
                    title={review.mode === "approve" ? "Akceptacja urlopu" : "Odrzucenie wniosku"}
                    subtitle={`${review.request.barberName} · ${review.request.startDate}${review.request.endDate !== review.request.startDate ? ` – ${review.request.endDate}` : ""}`}
                    accentBorder={review.mode === "reject" ? "danger" : "default"}
                    footer={
                        <div className="flex flex-wrap justify-end gap-2">
                            <button type="button" className={BTN_SECONDARY} onClick={() => setReview(null)} disabled={isPending}>
                                Anuluj
                            </button>
                            <button
                                type="button"
                                className={review.mode === "approve" ? BTN_PRIMARY : BTN_DANGER}
                                onClick={confirm}
                                disabled={isPending || (review.mode === "approve" && collisions === null) || (review.mode === "reject" && note.trim().length < 3)}
                            >
                                {review.mode === "approve" ? "Zaakceptuj i dodaj do grafiku" : "Odrzuć wniosek"}
                            </button>
                        </div>
                    }
                >
                    <div className="space-y-4">
                        {review.mode === "approve" &&
                            (collisions === null ? (
                                <p className="text-sm text-on-surface-variant" aria-live="polite">
                                    Sprawdzanie kolizji z wizytami…
                                </p>
                            ) : collisions.length === 0 ? (
                                <p className="text-sm text-on-surface-variant">Brak wizyt w tym okresie. Grafik zostanie zaktualizowany bez kolizji.</p>
                            ) : (
                                <div className="rounded-xl border border-warning-border bg-warning/10 p-3 space-y-2">
                                    <p className="flex items-center gap-2 text-sm font-bold text-warning-fg">
                                        <AlertTriangle className="w-4 h-4" aria-hidden /> {collisions.length} wizyt koliduje z urlopem
                                    </p>
                                    <ul className="space-y-1 text-xs text-on-surface">
                                        {collisions.map((c) => (
                                            <li key={c.reservationId} className="tabular-nums">
                                                {c.date} {c.time}–{c.endTime} · {c.clientName} · {c.services}
                                                {c.candidates.length > 0 ? ` (wolni: ${c.candidates.map((x) => x.barberName).join(", ")})` : " (brak wolnego barbera)"}
                                            </li>
                                        ))}
                                    </ul>
                                    <p className="text-xs text-on-surface-variant">Po akceptacji przeniesiesz te wizyty lub powiadomisz klientów w zakładce Wyjątki.</p>
                                </div>
                            ))}
                        <label className="block space-y-1">
                            <span className="text-xs font-bold text-on-surface-variant">{review.mode === "approve" ? "Uwagi dla barbera (opcjonalnie)" : "Powód odrzucenia"}</span>
                            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={300} />
                        </label>
                        {error && (
                            <p role="alert" className="text-sm text-danger-fg">
                                {error}
                            </p>
                        )}
                    </div>
                </Modal>
            )}
        </section>
    );
}
