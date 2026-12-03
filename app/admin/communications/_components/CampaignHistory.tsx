"use client";

import { estimateCampaignEta } from "@/lib/marketing/campaign-eta";
import { CAMPAIGN_BATCH_SIZE } from "@/lib/marketing/campaign-constants";
import { useCallback, useEffect, useState, useTransition } from "react";
import { RefreshCw, XCircle } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { formatDateTime } from "@/lib/format";
import { cancelCampaignAction, getCampaignsAction, type CampaignListItem } from "../campaign-actions";

const STATUS: Record<string, { label: string; cls: string }> = {
    SCHEDULED: { label: "Zaplanowana", cls: "bg-warning-bg text-warning-fg border-warning-border" },
    SENDING: { label: "W wysyłce", cls: "bg-primary/10 text-primary border-primary/30" },
    SENT: { label: "Wysłana", cls: "bg-success-bg text-success-fg border-success-border" },
    CANCELLED: { label: "Anulowana", cls: "bg-surface-container-high text-on-surface-variant border-surface-container-highest" },
    DRAFT: { label: "Szkic", cls: "bg-surface-container-high text-on-surface-variant border-surface-container-highest" },
};

const hm = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" });

/** Historia kampanii z odświeżaniem po wysłaniu nowej (`refreshKey`). */
export function CampaignHistory({ refreshKey }: { refreshKey: number }) {
    const [items, setItems] = useState<CampaignListItem[] | null>(null);
    const [loadedAt, setLoadedAt] = useState(0);
    const [isPending, startTransition] = useTransition();

    const load = useCallback(() => {
        startTransition(async () => {
            try {
                setItems(await getCampaignsAction());
                setLoadedAt(Date.now());
            } catch {
                notify.error("Nie udało się wczytać listy kampanii.");
            }
        });
    }, []);

    useEffect(() => {
        load();
    }, [load, refreshKey]);

    const cancel = (id: string) =>
        startTransition(async () => {
            const res = await cancelCampaignAction(id);
            if (res.error) return void notify.error(res.error);
            notify.success("Kampania anulowana.");
            setItems(await getCampaignsAction());
        });

    return (
        <section aria-labelledby="campaign-history-h" className="rounded-2xl border border-surface-container-high bg-surface-container p-4 space-y-3 min-w-0">
            <p className="text-xs text-on-surface-variant">
                Wysyłka działa w tle: co 5 minut serwer wysyła kolejne {CAMPAIGN_BATCH_SIZE} wiadomości (zadanie harmonogramu, tzw. cron). Duże kampanie docierają więc partiami, a skrzynki pocztowe mogą dodać własne opóźnienie.
            </p>
            <div className="flex items-center justify-between gap-2">
                <h3 id="campaign-history-h" className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    Ostatnie kampanie
                </h3>
                <button
                    type="button"
                    onClick={load}
                    disabled={isPending}
                    aria-label="Odśwież listę kampanii"
                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-surface-container-high text-on-surface hover:bg-surface-container-high disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                    <RefreshCw className={`w-4 h-4 ${isPending ? "animate-spin" : ""}`} aria-hidden />
                </button>
            </div>
            {items === null ? (
                <p className="text-xs text-on-surface-variant">Wczytywanie…</p>
            ) : items.length === 0 ? (
                <p className="text-xs text-on-surface-variant">Brak kampanii.</p>
            ) : (
                <ul className="divide-y divide-surface-container-high/60">
                    {items.map((c) => {
                        const st = STATUS[c.status] ?? STATUS.DRAFT;
                        const done = c.sent + c.failed;
                        const total = done + c.queued;
                        return (
                            <li key={c.id} className="py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 min-w-0">
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-bold text-on-surface truncate">{c.title}</p>
                                    <p className="text-xs text-on-surface-variant tabular-nums">
                                        {c.status === "SCHEDULED" && c.scheduledAt
                                            ? `Wysyłka ${formatDateTime(c.scheduledAt, "dd.MM.yyyy, HH:mm")}`
                                            : c.sentAt
                                              ? `Wysłano ${formatDateTime(c.sentAt, "dd.MM.yyyy, HH:mm")}`
                                              : `Utworzono ${formatDateTime(c.createdAt, "dd.MM.yyyy, HH:mm")}`}
                                        {" · "}
                                        {c.channels.join(", ")}
                                        {total > 0 && ` · ${c.sent}/${total} wysłanych${c.failed ? `, ${c.failed} błędów` : ""}`}
                                    </p>
                                    {c.status === "SENDING" && c.queued > 0 && (() => {
                                        const eta = estimateCampaignEta(c.queued, new Date(loadedAt), CAMPAIGN_BATCH_SIZE);
                                        return eta ? (
                                            <p className="text-xs text-primary tabular-nums">
                                                W kolejce {c.queued} · następna partia ok. {hm.format(eta.nextRunAt)} · koniec ok. {hm.format(eta.finishAt)}
                                            </p>
                                        ) : null;
                                    })()}
                                </div>
                                <span className={`self-start sm:self-auto px-2 py-0.5 rounded-xl text-xs font-bold border ${st.cls}`}>{st.label}</span>
                                {c.status === "SCHEDULED" && (
                                    <button
                                        type="button"
                                        onClick={() => cancel(c.id)}
                                        disabled={isPending}
                                        className="min-h-11 px-3 rounded-xl border border-danger/40 text-danger text-xs font-bold inline-flex items-center gap-1.5 hover:bg-danger/10 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
                                    >
                                        <XCircle className="w-4 h-4" aria-hidden /> Anuluj
                                    </button>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
