"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Archive, ArchiveRestore, CheckCircle2, Inbox, Lock, Mail, Phone, Reply, UserRound } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { closeInquiryAction, replyToInquiryAction, setInquiryStatusAction, type InboxItem } from "../inbox-actions";
import { nextInquiryStatus, type InquiryStatus } from "@/lib/support/inquiry-status";

const STATUS_LABEL: Record<InquiryStatus, string> = { NEW: "Nowe", ANSWERED: "Odpowiedziane", CLOSED: "Zamknięte", ARCHIVED: "Archiwum" };
const dateFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/**
 * Zgłoszenia z formularza kontaktowego: Nowe (czeka na salon) → Odpowiedziane (czeka na klienta) → Zamknięte / Archiwum.
 * Zgłoszenie z konta to wątek – klient odpisuje i zamyka sprawę w „Wiadomości → Moje zgłoszenia”.
 */
export function InboxPanel({ initialItems }: { initialItems: InboxItem[] }) {
    const [items, setItems] = useState(initialItems);
    const [status, setStatus] = useState<InquiryStatus>("NEW");
    const [query, setQuery] = useState("");
    const [openId, setOpenId] = useState<string | null>(initialItems.find((i) => i.status === "NEW")?.id ?? null);
    const [draft, setDraft] = useState("");
    const [isPending, startTransition] = useTransition();

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return items.filter(
            (i) => i.status === status && (!q || `${i.number} ${i.name} ${i.email} ${i.subject} ${i.message} ${i.messages.map((m) => m.body).join(" ")}`.toLowerCase().includes(q))
        );
    }, [items, status, query]);
    const open = items.find((i) => i.id === openId) ?? null;

    const update = (id: string, patch: Partial<InboxItem>) => setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));

    const sendReply = () => {
        if (!open) return;
        const body = draft.trim();
        startTransition(async () => {
            const res = await replyToInquiryAction(open.id, body);
            if (res.error) return void notify.error(res.error);
            const now = new Date().toISOString();
            update(open.id, {
                reply: body,
                status: "ANSWERED",
                repliedAt: now,
                closedAt: null,
                closedBy: null,
                messages: [...open.messages, { id: `local-${now}`, authorRole: "SALON", body, createdAt: now }],
            });
            setDraft("");
            notify.success(
                res.inApp
                    ? res.emailed
                        ? `Odpowiedź wysłana: w aplikacji klienta i na ${open.email}.`
                        : "Odpowiedź widoczna w aplikacji klienta (e-mail nie wyszedł)."
                    : `Odpowiedź wysłana na ${open.email}.`
            );
        });
    };

    const close = (item: InboxItem) =>
        startTransition(async () => {
            const res = await closeInquiryAction(item.id);
            if (res.error) return void notify.error(res.error);
            update(item.id, { status: "CLOSED", closedAt: new Date().toISOString(), closedBy: "SALON" });
            notify.success(item.linkedToAccount ? "Sprawa zamknięta – klient dostał powiadomienie." : "Sprawa zamknięta.");
        });

    const move = (item: InboxItem, to: InquiryStatus) => {
        startTransition(async () => {
            await setInquiryStatusAction(item.id, to);
            update(item.id, { status: to });
            if (openId === item.id) setOpenId(null);
        });
    };

    const lastAuthor = (i: InboxItem): "CLIENT" | "SALON" => i.messages.at(-1)?.authorRole ?? "CLIENT";

    const tab = "min-h-11 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
    const btn = "min-h-11 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

    return (
        <section className="grid grid-cols-1 lg:grid-cols-[22rem_1fr] gap-4 min-w-0">
            <div className="rounded-2xl border border-surface-container-high bg-surface-container p-3 space-y-3 min-w-0">
                <div role="tablist" aria-label="Status wiadomości" className="flex flex-wrap gap-1.5">
                    {(Object.keys(STATUS_LABEL) as InquiryStatus[]).map((s) => (
                        <button
                            key={s}
                            type="button"
                            role="tab"
                            aria-selected={status === s}
                            onClick={() => setStatus(s)}
                            className={`${tab} ${status === s ? "bg-primary text-on-primary" : "bg-surface-input border border-surface-container-high text-on-surface-variant"}`}
                        >
                            {STATUS_LABEL[s]} ({items.filter((i) => i.status === s).length})
                        </button>
                    ))}
                </div>
                <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Szukaj: nadawca, temat, treść"
                    aria-label="Szukaj wiadomości"
                    className="w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 outline-none"
                />
                <ul className="space-y-1.5 max-h-[60dvh] overflow-y-auto">
                    {visible.length === 0 && <li className="text-xs text-on-surface-variant text-center py-8">Brak wiadomości.</li>}
                    {visible.map((i) => (
                        <li key={i.id}>
                            <button
                                type="button"
                                onClick={() => {
                                    setOpenId(i.id);
                                    setDraft("");
                                }}
                                className={`w-full text-left rounded-xl border p-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                    openId === i.id ? "border-primary bg-primary/10" : "border-surface-container-high bg-surface-input hover:border-primary/40"
                                }`}
                            >
                                <span className="flex items-center justify-between gap-2 text-xs">
                                    <span className="font-bold text-on-surface truncate">{i.name}</span>
                                    <span className="text-on-surface-variant shrink-0">{dateFmt.format(new Date(i.messages.at(-1)?.createdAt ?? i.createdAt))}</span>
                                </span>
                                <span className="block text-xs text-on-surface truncate mt-0.5">
                                    <span className="font-bold text-on-surface-variant tabular-nums">{i.number}</span> {i.subject}
                                </span>
                                <span className="block text-xs text-on-surface-variant truncate">{i.messages.at(-1)?.body ?? i.message}</span>
                                {i.status === "NEW" && i.messages.some((m) => m.authorRole === "CLIENT") && (
                                    <span className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-primary">
                                        <Reply className="w-3.5 h-3.5" aria-hidden /> Klient dopisał
                                    </span>
                                )}
                                {i.status !== "NEW" && i.repliedAt && (
                                    <span className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-success-fg">
                                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden /> Odpowiedziano {dateFmt.format(new Date(i.repliedAt))}
                                    </span>
                                )}
                            </button>
                        </li>
                    ))}
                </ul>
            </div>

            <div className="rounded-2xl border border-surface-container-high bg-surface-container p-4 min-w-0">
                {!open ? (
                    <div className="flex flex-col items-center justify-center text-center py-16 text-on-surface-variant">
                        <Inbox className="w-8 h-8 mb-2" aria-hidden />
                        <p className="text-xs">Wybierz wiadomość z listy.</p>
                    </div>
                ) : (
                    <article className="space-y-4">
                        <header className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                                <h2 className="text-sm font-bold text-on-surface">
                                    <span className="text-on-surface-variant tabular-nums" data-testid="inbox-ticket-number">{open.number}</span> {open.subject}
                                </h2>
                                <p className="text-xs text-on-surface-variant mt-0.5 flex flex-wrap gap-x-3 gap-y-1">
                                    <span>{open.name}</span>
                                    {open.matchedClient && (
                                        <Link
                                            href={`/admin/users/${open.matchedClient.id}`}
                                            data-testid="inbox-client-profile"
                                            className="inline-flex items-center gap-1 text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                                        >
                                            <UserRound className="w-3.5 h-3.5" aria-hidden /> Profil klienta
                                        </Link>
                                    )}
                                    <a href={`mailto:${open.email}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                                        <Mail className="w-3.5 h-3.5" aria-hidden /> {open.email}
                                    </a>
                                    {open.phone && (
                                        <a href={`tel:${open.phone.replace(/\s+/g, "")}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                                            <Phone className="w-3.5 h-3.5" aria-hidden /> {open.phone}
                                        </a>
                                    )}
                                </p>
                                <p className="text-xs text-on-surface-variant mt-1">
                                    {open.linkedToAccount ? "Zgłoszenie z konta – klient widzi wątek w aplikacji." : "Nadawca bez konta – odpowiedź tylko e-mailem."}
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {(open.status === "NEW" || open.status === "ANSWERED") && (
                                    <button type="button" onClick={() => close(open)} disabled={isPending} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                                        <Lock className="w-4 h-4" aria-hidden /> Zamknij sprawę
                                    </button>
                                )}
                                {open.status === "ARCHIVED" ? (
                                    <button type="button" onClick={() => move(open, nextInquiryStatus("ARCHIVED", "RESTORE", lastAuthor(open)))} disabled={isPending} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                                        <ArchiveRestore className="w-4 h-4" aria-hidden /> Przywróć
                                    </button>
                                ) : (
                                    <button type="button" onClick={() => move(open, "ARCHIVED")} disabled={isPending} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                                        <Archive className="w-4 h-4" aria-hidden /> Archiwizuj
                                    </button>
                                )}
                            </div>
                        </header>

                        <ol className="space-y-3" aria-label="Wątek zgłoszenia" data-testid="inbox-thread">
                            <li className="rounded-xl bg-surface-input border border-surface-container-high p-3 mr-8">
                                <p className="text-xs font-bold text-on-surface-variant mb-1">{open.name} · {dateFmt.format(new Date(open.createdAt))}</p>
                                <p className="text-sm text-on-surface whitespace-pre-wrap">{open.message}</p>
                            </li>
                            {open.messages.map((m) =>
                                m.authorRole === "SALON" ? (
                                    <li key={m.id} className="rounded-xl border border-success-border bg-success-bg p-3 ml-8">
                                        <p className="text-xs font-bold text-success-fg mb-1">Odpowiedziano · {dateFmt.format(new Date(m.createdAt))}</p>
                                        <p className="text-sm text-on-surface whitespace-pre-wrap">{m.body}</p>
                                    </li>
                                ) : (
                                    <li key={m.id} className="rounded-xl bg-surface-input border border-primary/30 p-3 mr-8">
                                        <p className="text-xs font-bold text-primary mb-1">{open.name} dopisał(a) · {dateFmt.format(new Date(m.createdAt))}</p>
                                        <p className="text-sm text-on-surface whitespace-pre-wrap">{m.body}</p>
                                    </li>
                                )
                            )}
                            {open.status === "CLOSED" && (
                                <li className="text-xs text-on-surface-variant inline-flex items-center gap-1.5">
                                    <Lock className="w-3.5 h-3.5" aria-hidden />
                                    Zamknięte przez {open.closedBy === "CLIENT" ? "klienta" : "salon"}
                                    {open.closedAt ? ` · ${dateFmt.format(new Date(open.closedAt))}` : ""}
                                </li>
                            )}
                        </ol>

                        {open.status !== "ARCHIVED" && (
                            <div className="space-y-2">
                                <label htmlFor="inbox-reply" className="text-xs font-bold text-on-surface">
                                    {open.messages.some((m) => m.authorRole === "SALON") ? "Kolejna odpowiedź" : open.linkedToAccount ? "Odpowiedz (aplikacja + e-mail)" : "Odpowiedz e-mailem"}
                                </label>
                                <textarea
                                    id="inbox-reply"
                                    rows={5}
                                    value={draft}
                                    onChange={(e) => setDraft(e.target.value)}
                                    className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-sm rounded-xl p-3 outline-none"
                                />
                                <button type="button" onClick={sendReply} disabled={isPending || draft.trim().length < 5} className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}>
                                    <Reply className="w-4 h-4" aria-hidden /> {isPending ? "Wysyłanie…" : "Wyślij odpowiedź"}
                                </button>
                            </div>
                        )}
                    </article>
                )}
            </div>
        </section>
    );
}
