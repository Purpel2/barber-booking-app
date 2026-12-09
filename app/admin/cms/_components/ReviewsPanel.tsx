"use client";

import { useMemo, useState, useTransition } from "react";
import { Check, EyeOff, MessageSquareReply, MessageSquareX, Star, Trash2 } from "lucide-react";
import { Avatar } from "@/lib/ui/Avatar";
import { notify } from "@/lib/ui/notify";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive";
import { fillReviewTemplate, type ReviewReplyTemplateItem } from "@/lib/cms/review-reply-templates";
import { bulkApproveReviews, deleteReview, deleteReviewReply, replyToReview, toggleReviewApproval, type AdminReviewItem } from "../actions";
import { ReplyTemplatePicker } from "./ReplyTemplatePicker";

type Filter = "PENDING" | "NO_REPLY" | "LOW" | "ALL";
const dateFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", year: "numeric" });

/**
 * Moderacja opinii: publikacja, odpowiedź (z formułki, edytowalnej do zapisu), usuwanie odpowiedzi i opinii.
 * @param initialReviews - Opinie z autorami.
 * @param templates - Formułki odpowiedzi z zakładki „Formułki”.
 */
export function ReviewsPanel({ initialReviews, templates }: { initialReviews: AdminReviewItem[]; templates: ReviewReplyTemplateItem[] }) {
    const [reviews, setReviews] = useState(initialReviews);
    const [filter, setFilter] = useState<Filter>(initialReviews.some((r) => !r.isApproved) ? "PENDING" : "NO_REPLY");
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const [toDelete, setToDelete] = useState<AdminReviewItem | null>(null);
    const [replyToDelete, setReplyToDelete] = useState<AdminReviewItem | null>(null);
    const [isPending, startTransition] = useTransition();

    const counts = {
        PENDING: reviews.filter((r) => !r.isApproved).length,
        NO_REPLY: reviews.filter((r) => !r.adminReply).length,
        LOW: reviews.filter((r) => r.rating <= 3).length,
        ALL: reviews.length,
    };
    const visible = useMemo(
        () =>
            reviews.filter((r) =>
                filter === "PENDING" ? !r.isApproved : filter === "NO_REPLY" ? !r.adminReply : filter === "LOW" ? r.rating <= 3 : true
            ),
        [reviews, filter]
    );
    const patch = (id: string, p: Partial<AdminReviewItem>) => setReviews((prev) => prev.map((r) => (r.id === id ? { ...r, ...p } : r)));

    const toggleApproval = (r: AdminReviewItem) =>
        startTransition(async () => {
            const res = await toggleReviewApproval(r.id, !r.isApproved);
            if (res.error) return void notify.error(res.error);
            patch(r.id, { isApproved: !r.isApproved });
        });

    const approveAllPending = () =>
        startTransition(async () => {
            const ids = reviews.filter((r) => !r.isApproved).map((r) => r.id);
            const res = await bulkApproveReviews(ids, true);
            if (res.error) return void notify.error(res.error);
            setReviews((prev) => prev.map((r) => (ids.includes(r.id) ? { ...r, isApproved: true } : r)));
            notify.success(`Opublikowano ${ids.length} opinii.`);
        });

    const saveReply = (r: AdminReviewItem) =>
        startTransition(async () => {
            const text = drafts[r.id] ?? r.adminReply ?? "";
            const res = await replyToReview(r.id, text);
            if (res.error) return void notify.error(res.error);
            patch(r.id, { adminReply: res.adminReply ?? text });
            setDrafts((prev) => {
                const next = { ...prev };
                delete next[r.id];
                return next;
            });
            notify.success("Odpowiedź opublikowana.");
        });

    const confirmDeleteReply = async () => {
        if (!replyToDelete) return;
        const target = replyToDelete;
        const res = await deleteReviewReply(target.id);
        setReplyToDelete(null);
        if (res.error) return void notify.error(res.error);
        patch(target.id, { adminReply: null });
        setDrafts((prev) => {
            const next = { ...prev };
            delete next[target.id];
            return next;
        });
        notify.success("Odpowiedź usunięta.");
    };

    const confirmDelete = async () => {
        if (!toDelete) return;
        const res = await deleteReview(toDelete.id);
        if (res.error) notify.error(res.error);
        else setReviews((prev) => prev.filter((r) => r.id !== toDelete.id));
        setToDelete(null);
    };

    const chip = (active: boolean) =>
        `min-h-11 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            active ? "bg-primary text-on-primary" : "bg-surface-input border border-surface-container-high text-on-surface-variant"
        }`;
    const btn = "min-h-11 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

    return (
        <section className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div role="tablist" aria-label="Filtr opinii" className="flex flex-wrap gap-1.5">
                    {([
                        ["PENDING", "Do moderacji"],
                        ["NO_REPLY", "Bez odpowiedzi"],
                        ["LOW", "Oceny ≤ 3"],
                        ["ALL", "Wszystkie"],
                    ] as [Filter, string][]).map(([id, label]) => (
                        <button key={id} type="button" role="tab" aria-selected={filter === id} onClick={() => setFilter(id)} className={chip(filter === id)}>
                            {label} ({counts[id]})
                        </button>
                    ))}
                </div>
                {counts.PENDING > 0 && (
                    <button type="button" onClick={approveAllPending} disabled={isPending} className={`${btn} bg-primary text-on-primary`}>
                        <Check className="w-4 h-4" aria-hidden /> Opublikuj wszystkie oczekujące
                    </button>
                )}
            </div>

            {visible.length === 0 ? (
                <p className="text-xs text-on-surface-variant text-center py-12 rounded-2xl border border-surface-container-high bg-surface-container">Brak opinii w tym widoku.</p>
            ) : (
                <ul className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                    {visible.map((r) => {
                        const draft = drafts[r.id] ?? r.adminReply ?? "";
                        return (
                            <li key={r.id} className={`rounded-2xl border p-4 space-y-3 min-w-0 ${r.isApproved ? "border-surface-container-high bg-surface-container" : "border-warning-border bg-warning-bg/30"}`}>
                                <header className="flex items-start justify-between gap-3">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <Avatar src={r.user.avatarUrl} name={`${r.user.firstName} ${r.user.lastName}`} size="sm" shape="rounded" />
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold text-on-surface truncate">
                                                {r.user.firstName} {r.user.lastName.charAt(0)}. · {r.barber.name}
                                            </p>
                                            <p className="text-xs text-on-surface-variant">
                                                {dateFmt.format(new Date(r.createdAt))}
                                                {r.reservation?.services[0] ? ` · ${r.reservation.services.map((s) => s.service.name).join(", ")}` : ""}
                                            </p>
                                        </div>
                                    </div>
                                    <span className="flex items-center gap-0.5 shrink-0" aria-label={`Ocena ${r.rating} z 5`}>
                                        {Array.from({ length: 5 }, (_, i) => (
                                            <Star key={i} className={`w-4 h-4 ${i < r.rating ? "text-primary fill-primary" : "text-on-surface-variant/40"}`} aria-hidden />
                                        ))}
                                    </span>
                                </header>
                                {r.comment && <p className="text-sm text-on-surface whitespace-pre-wrap">{r.comment}</p>}

                                <div className="space-y-2">
                                    <ReplyTemplatePicker
                                        templates={templates}
                                        rating={r.rating}
                                        onPick={(t) =>
                                            setDrafts((prev) => ({
                                                ...prev,
                                                [r.id]: fillReviewTemplate(t.text, { firstName: r.user.firstName, barberName: r.barber.name }),
                                            }))
                                        }
                                    />
                                    <label className="sr-only" htmlFor={`reply-${r.id}`}>Odpowiedź salonu</label>
                                    <textarea
                                        id={`reply-${r.id}`}
                                        rows={3}
                                        value={draft}
                                        onChange={(e) => setDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))}
                                        placeholder="Publiczna odpowiedź salonu…"
                                        className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-sm rounded-xl p-3 outline-none"
                                    />
                                </div>

                                <footer className="flex flex-wrap items-center gap-2">
                                    <button type="button" onClick={() => saveReply(r)} disabled={isPending || draft.trim().length < 3 || draft === r.adminReply} className={`${btn} bg-primary text-on-primary`}>
                                        <MessageSquareReply className="w-4 h-4" aria-hidden /> {r.adminReply ? "Zapisz odpowiedź" : "Odpowiedz"}
                                    </button>
                                    {r.adminReply && (
                                        <button type="button" onClick={() => setReplyToDelete(r)} disabled={isPending} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface hover:text-danger`}>
                                            <MessageSquareX className="w-4 h-4" aria-hidden /> Usuń odpowiedź
                                        </button>
                                    )}
                                    <button type="button" onClick={() => toggleApproval(r)} disabled={isPending} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                                        {r.isApproved ? <EyeOff className="w-4 h-4" aria-hidden /> : <Check className="w-4 h-4" aria-hidden />}
                                        {r.isApproved ? "Ukryj" : "Opublikuj"}
                                    </button>
                                    <button type="button" onClick={() => setToDelete(r)} className={`${btn} ml-auto text-on-surface-variant hover:text-danger`} aria-label="Usuń opinię">
                                        <Trash2 className="w-4 h-4" aria-hidden />
                                    </button>
                                </footer>
                            </li>
                        );
                    })}
                </ul>
            )}

            <ConfirmDestructive
                isOpen={Boolean(replyToDelete)}
                onClose={() => setReplyToDelete(null)}
                onConfirm={confirmDeleteReply}
                title="Usuń odpowiedź"
                description="Odpowiedź salonu zniknie ze strony. Opinia klienta zostaje."
                confirmButtonText="Usuń odpowiedź"
                isDestructive
            />
            <ConfirmDestructive
                isOpen={Boolean(toDelete)}
                onClose={() => setToDelete(null)}
                onConfirm={confirmDelete}
                title="Usuń opinię"
                description="Opinia zniknie trwale. Zwykle wystarczy ją ukryć."
                confirmButtonText="Usuń"
                isDestructive
            />
        </section>
    );
}
