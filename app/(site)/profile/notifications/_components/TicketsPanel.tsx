"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, Lock, MessageSquarePlus, Send } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { INQUIRY_BODY_LIMITS, INQUIRY_STATUS_LABEL } from "@/lib/support/inquiry-status";
import { closeMyTicketAction, markMyTicketReadAction, replyToMyTicketAction, type MyTicket } from "../ticket-actions";
import { StatusBadge, type StatusTone } from "@/app/admin/_kit/ui/StatusBadge";

const dateFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

const STATUS_TONE: Record<MyTicket["status"], StatusTone> = {
    NEW: "neutral",
    ANSWERED: "success",
    CLOSED: "muted",
    ARCHIVED: "muted",
};

/** „Moje zgłoszenia”: lista wątków z salonem, podgląd, dopisanie wiadomości i zamknięcie sprawy. */
export function TicketsPanel({ initialTickets, initialOpenId }: { initialTickets: MyTicket[]; initialOpenId: string | null }) {
    const [tickets, setTickets] = useState(initialTickets);
    const [openId, setOpenId] = useState<string | null>(initialOpenId && initialTickets.some((t) => t.id === initialOpenId) ? initialOpenId : null);
    const [draft, setDraft] = useState("");
    const [isPending, startTransition] = useTransition();
    const open = tickets.find((t) => t.id === openId) ?? null;

    useEffect(() => {
        if (!openId) return;
        const t = tickets.find((x) => x.id === openId);
        if (!t?.unread) return;
        void markMyTicketReadAction(openId).then(() => setTickets((prev) => prev.map((x) => (x.id === openId ? { ...x, unread: false } : x))));
    }, [openId, tickets]);

    const patch = (id: string, p: Partial<MyTicket>) => setTickets((prev) => prev.map((t) => (t.id === id ? { ...t, ...p } : t)));

    const send = () => {
        if (!open) return;
        const body = draft.trim();
        startTransition(async () => {
            const res = await replyToMyTicketAction(open.id, body);
            if (res.error) return void notify.error(res.error);
            const now = new Date().toISOString();
            patch(open.id, { status: "NEW", closedBy: null, updatedAt: now, messages: [...open.messages, { id: `local-${now}`, authorRole: "CLIENT", body, createdAt: now }] });
            setDraft("");
            notify.success(open.status === "CLOSED" ? "Wiadomość wysłana – sprawa wróciła do salonu." : "Wiadomość wysłana do salonu.");
        });
    };

    const close = () => {
        if (!open) return;
        startTransition(async () => {
            const res = await closeMyTicketAction(open.id);
            if (res.error) return void notify.error(res.error);
            patch(open.id, { status: "CLOSED", closedBy: "CLIENT" });
            notify.success("Sprawa zamknięta. Możesz ją otworzyć, dopisując wiadomość.");
        });
    };

    const btn = "min-h-11 px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

    if (tickets.length === 0) {
        return (
            <section className="rounded-2xl border border-surface-container-high bg-surface-container p-8 text-center space-y-3" data-testid="tickets-empty">
                <p className="text-sm text-on-surface">Nie masz jeszcze zgłoszeń.</p>
                <p className="text-xs text-on-surface-variant">Wiadomość z formularza kontaktowego pojawi się tutaj razem z odpowiedzią salonu.</p>
                <Link href="/contact#formularz" className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}>
                    <MessageSquarePlus className="w-4 h-4" aria-hidden /> Napisz do salonu
                </Link>
            </section>
        );
    }

    return (
        <section className="grid grid-cols-1 lg:grid-cols-[20rem_1fr] gap-4 min-w-0" data-testid="tickets-panel">
            <div className={`space-y-3 min-w-0 ${open ? "hidden lg:block" : ""}`}>
                <Link href="/contact#formularz" className={`${btn} w-full bg-surface-container border border-surface-container-high text-on-surface hover:border-primary/50`}>
                    <MessageSquarePlus className="w-4 h-4 text-primary" aria-hidden /> Nowe zgłoszenie
                </Link>
                <ul className="space-y-2" aria-label="Moje zgłoszenia">
                    {tickets.map((t) => (
                        <li key={t.id}>
                            <button
                                type="button"
                                onClick={() => {
                                    setOpenId(t.id);
                                    setDraft("");
                                }}
                                aria-current={openId === t.id ? "true" : undefined}
                                className={`w-full text-left rounded-2xl border p-3.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${openId === t.id ? "border-primary bg-primary/10" : "border-surface-container-high bg-surface-container hover:border-primary/40"
                                    }`}
                            >
                                <span className="flex items-start justify-between gap-2">
                                    <span className="text-sm font-bold text-on-surface truncate">{t.subject}</span>
                                    {t.unread && <span className="w-2.5 h-2.5 mt-1.5 rounded-full bg-primary shrink-0" aria-label="Nowa odpowiedź" />}
                                </span>
                                <span className="mt-1.5 flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-bold text-on-surface-variant tabular-nums">{t.number}</span>
                                    <StatusBadge tone={STATUS_TONE[t.status]}>{INQUIRY_STATUS_LABEL[t.status]}</StatusBadge>
                                    <span className="text-xs text-on-surface-variant tabular-nums">{dateFmt.format(new Date(t.updatedAt))}</span>
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            </div>

            <div className={`rounded-2xl border border-surface-container-high bg-surface-container p-4 sm:p-5 min-w-0 ${open ? "" : "hidden lg:block"}`}>
                {!open ? (
                    <p className="text-xs text-on-surface-variant text-center py-16">Wybierz zgłoszenie z listy.</p>
                ) : (
                    <article className="space-y-4">
                        <header className="space-y-2">
                            <button type="button" onClick={() => setOpenId(null)} className={`${btn} lg:hidden -ml-2 px-2 text-on-surface-variant hover:text-on-surface`}>
                                <ArrowLeft className="w-4 h-4" aria-hidden /> Wszystkie zgłoszenia
                            </button>
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <h2 className="text-base font-bold text-on-surface wrap-break-word">{open.subject}</h2>
                                    <p className="text-xs text-on-surface-variant mt-0.5">
                                        <span className="font-bold tabular-nums" data-testid="ticket-number">Zgłoszenie {open.number}</span> · {INQUIRY_STATUS_LABEL[open.status]}
                                        {open.status === "CLOSED" && open.closedBy ? ` (${open.closedBy === "CLIENT" ? "przez Ciebie" : "przez salon"})` : ""}
                                    </p>
                                </div>
                                {(open.status === "NEW" || open.status === "ANSWERED") && (
                                    <button type="button" onClick={close} disabled={isPending} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                                        <Lock className="w-4 h-4" aria-hidden /> Zamknij sprawę
                                    </button>
                                )}
                            </div>
                        </header>

                        <ol className="space-y-3" aria-label="Rozmowa z salonem">
                            {open.messages.map((m) => (
                                <li
                                    key={m.id}
                                    className={`rounded-2xl p-3.5 border ${m.authorRole === "SALON" ? "border-success-border bg-success-bg mr-6 sm:mr-12" : "border-surface-container-high bg-surface-input ml-6 sm:ml-12"}`}
                                >
                                    <p className={`text-xs font-bold mb-1 ${m.authorRole === "SALON" ? "text-success-fg" : "text-on-surface-variant"}`}>
                                        {m.authorRole === "SALON" ? "Salon" : "Ty"} · {dateFmt.format(new Date(m.createdAt))}
                                    </p>
                                    <p className="text-sm text-on-surface whitespace-pre-wrap wrap-break-word">{m.body}</p>
                                </li>
                            ))}
                        </ol>

                        <div className="space-y-2">
                            <label htmlFor="ticket-reply" className="text-xs font-bold text-on-surface">
                                {open.status === "CLOSED" ? "Dopisz coś jeszcze (sprawa wróci do salonu)" : "Twoja wiadomość"}
                            </label>
                            <textarea
                                id="ticket-reply"
                                rows={4}
                                maxLength={INQUIRY_BODY_LIMITS.max}
                                value={draft}
                                onChange={(e) => setDraft(e.target.value)}
                                className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-sm rounded-xl p-3 outline-none"
                            />
                            <button type="button" onClick={send} disabled={isPending || draft.trim().length < INQUIRY_BODY_LIMITS.min} className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}>
                                <Send className="w-4 h-4" aria-hidden /> {isPending ? "Wysyłanie…" : "Wyślij"}
                            </button>
                        </div>
                    </article>
                )}
            </div>
        </section>
    );
}
