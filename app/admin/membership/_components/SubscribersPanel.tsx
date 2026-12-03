"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { CalendarClock, Gift, Pause, Play, XCircle, RotateCcw } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { StatusBadge, type StatusTone } from "@/app/admin/_kit/ui/StatusBadge";
import { usageTone } from "@/lib/ui/status-tones";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive";
import { addBonusVisitAction, cancelAtPeriodEndAction, pauseSubscriberAction, type SubscriberItem } from "../actions";

const dateFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", year: "numeric" });

const PAYMENT_LABEL: Record<string, { label: string; tone: StatusTone }> = {
    active: { label: "Opłacona", tone: "success" },
    trialing: { label: "Okres próbny", tone: "success" },
    past_due: { label: "Zaległa płatność", tone: "danger" },
    unpaid: { label: "Nieopłacona", tone: "danger" },
    incomplete: { label: "Niedokończona", tone: "warning" },
    paused: { label: "Wstrzymana", tone: "muted" },
};

type Pending = { sub: SubscriberItem; kind: "pause" | "resume" | "cancel" | "uncancel" | "bonus" } | null;

/** Lista subskrybentów: plan, status, odnowienie, wykorzystanie limitu, płatność Stripe + akcje. */
export function SubscribersPanel({ initial }: { initial: SubscriberItem[] }) {
    const [subs, setSubs] = useState(initial);
    const [query, setQuery] = useState("");
    const [pending, setPending] = useState<Pending>(null);
    const [isPending, startTransition] = useTransition();

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return subs.filter((s) => !q || `${s.fullName} ${s.email ?? ""} ${s.planName}`.toLowerCase().includes(q));
    }, [subs, query]);
    const pastDue = subs.filter((s) => s.stripeStatus === "past_due" || s.stripeStatus === "unpaid").length;

    const run = async () => {
        if (!pending) return;
        const { sub, kind } = pending;
        setPending(null);
        startTransition(async () => {
            const res =
                kind === "pause" || kind === "resume"
                    ? await pauseSubscriberAction(sub.subscriptionId, kind === "pause")
                    : kind === "cancel" || kind === "uncancel"
                    ? await cancelAtPeriodEndAction(sub.subscriptionId, kind === "cancel")
                    : await addBonusVisitAction(sub.subscriptionId);
            if ("error" in res && res.error) return void notify.error(res.error);
            notify.success(res.message ?? "Zapisano.");
            setSubs((prev) =>
                prev.map((s) =>
                    s.subscriptionId !== sub.subscriptionId
                        ? s
                        : kind === "pause"
                        ? { ...s, status: "PAUSED" }
                        : kind === "resume"
                        ? { ...s, status: "ACTIVE" }
                        : kind === "cancel"
                        ? { ...s, cancelAtPeriodEnd: true }
                        : kind === "uncancel"
                        ? { ...s, cancelAtPeriodEnd: false }
                        : { ...s, bonusVisits: s.bonusVisits + 1, fullLimit: s.fullLimit + 1 }
                )
            );
        });
    };

    const confirmText: Record<NonNullable<Pending>["kind"], { title: string; body: (s: SubscriberItem) => string; cta: string; destructive: boolean }> = {
        pause: { title: "Wstrzymać subskrypcję?", body: (s) => `${s.fullName}: płatności i korzyści zostaną zawieszone do wznowienia.`, cta: "Wstrzymaj", destructive: true },
        resume: { title: "Wznowić subskrypcję?", body: (s) => `${s.fullName}: płatności i korzyści wracają.`, cta: "Wznów", destructive: false },
        cancel: { title: "Anulować z końcem okresu?", body: (s) => `${s.fullName}: korzyści do ${dateFmt.format(new Date(s.renewsAt))}, bez kolejnej płatności.`, cta: "Anuluj odnowienie", destructive: true },
        uncancel: { title: "Przywrócić odnawianie?", body: (s) => `${s.fullName}: subskrypcja odnowi się ${dateFmt.format(new Date(s.renewsAt))}.`, cta: "Przywróć", destructive: false },
        bonus: { title: "Dodać darmową wizytę?", body: (s) => `${s.fullName}: +1 pełna usługa w bieżącym okresie (do ${dateFmt.format(new Date(s.renewsAt))}).`, cta: "Dodaj", destructive: false },
    };

    const iconBtn = "min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-surface-container-high bg-surface-input text-on-surface-variant hover:text-on-surface cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

    return (
        <section className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-on-surface-variant">
                    {subs.filter((s) => s.status === "ACTIVE").length} aktywnych · {subs.filter((s) => s.status === "PAUSED").length} wstrzymanych
                    {pastDue > 0 && <span className="text-danger font-bold"> · {pastDue} z zaległą płatnością</span>}
                </p>
                <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Szukaj subskrybenta"
                    aria-label="Szukaj subskrybenta"
                    className="min-h-11 w-full sm:w-72 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 outline-none"
                />
            </div>
            {visible.length === 0 ? (
                <p className="text-xs text-on-surface-variant text-center py-12 rounded-2xl border border-surface-container-high bg-surface-container">Brak subskrybentów.</p>
            ) : (
                <ul className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                    {visible.map((s) => {
                        const pay = s.stripeStatus ? PAYMENT_LABEL[s.stripeStatus] ?? { label: s.stripeStatus, tone: "neutral" as StatusTone } : null;
                        const usagePct = s.fullLimit > 0 ? Math.min(100, Math.round((s.fullUsed / s.fullLimit) * 100)) : 0;
                        return (
                            <li key={s.subscriptionId} className="rounded-2xl border border-surface-container-high bg-surface-container p-4 space-y-3 min-w-0">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <Link href={`/admin/users/${s.userId}`} className="text-sm font-bold text-on-surface hover:text-primary truncate block">
                                            {s.fullName}
                                        </Link>
                                        <p className="text-xs text-on-surface-variant truncate">{s.planName}{s.email ? ` · ${s.email}` : ""}</p>
                                    </div>
                                    <div className="flex flex-wrap justify-end gap-1 shrink-0">
                                        {s.status === "PAUSED" && <StatusBadge tone="muted">Wstrzymana</StatusBadge>}
                                        {pay ? (
                                            <StatusBadge tone={pay.tone}>{pay.label}</StatusBadge>
                                        ) : (
                                            <StatusBadge tone="warning" title="Ta subskrypcja nie odnowi się sama — przedłużenie trzeba rozliczyć w salonie">
                                                Płatność ręczna
                                            </StatusBadge>
                                        )}
                                    </div>
                                </div>
                                <div>
                                    <div className="flex justify-between text-xs text-on-surface-variant mb-1">
                                        <span className="inline-flex flex-wrap items-center gap-1.5">Wizyty <StatusBadge tone={usageTone(s.fullUsed, s.fullLimit)} hideDot className="tabular-nums">{s.fullUsed}/{s.fullLimit}</StatusBadge>{s.bonusVisits > 0 ? ` (w tym +${s.bonusVisits} bonus)` : ""}{s.refreshLimit > 0 ? ` · odświeżenia ${s.refreshUsed}/${s.refreshLimit}` : ""}</span>
                                        <span className="inline-flex items-center gap-1">
                                            <CalendarClock className="w-3.5 h-3.5" aria-hidden />
                                            {s.cancelAtPeriodEnd ? "Kończy się" : "Odnowienie"} {dateFmt.format(new Date(s.renewsAt))}
                                        </span>
                                    </div>
                                    <div className="h-2 rounded-full bg-surface-container-high overflow-hidden" aria-hidden>
                                        <div className={`h-full ${usagePct >= 100 ? "bg-warning" : "bg-primary"}`} style={{ width: `${usagePct}%` }} />
                                    </div>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    <button type="button" disabled={isPending || s.status !== "ACTIVE"} onClick={() => setPending({ sub: s, kind: "bonus" })} className={`${iconBtn} px-3 gap-1.5 text-xs font-bold`}>
                                        <Gift className="w-4 h-4 text-primary" aria-hidden /> Dodaj darmową wizytę
                                    </button>
                                    <button type="button" disabled={isPending} onClick={() => setPending({ sub: s, kind: s.status === "PAUSED" ? "resume" : "pause" })} className={iconBtn} aria-label={s.status === "PAUSED" ? "Wznów subskrypcję" : "Wstrzymaj subskrypcję"} title={s.status === "PAUSED" ? "Wznów" : "Wstrzymaj"}>
                                        {s.status === "PAUSED" ? <Play className="w-4 h-4" aria-hidden /> : <Pause className="w-4 h-4" aria-hidden />}
                                    </button>
                                    <button type="button" disabled={isPending} onClick={() => setPending({ sub: s, kind: s.cancelAtPeriodEnd ? "uncancel" : "cancel" })} className={iconBtn} aria-label={s.cancelAtPeriodEnd ? "Przywróć odnawianie" : "Anuluj z końcem okresu"} title={s.cancelAtPeriodEnd ? "Przywróć odnawianie" : "Anuluj z końcem okresu"}>
                                        {s.cancelAtPeriodEnd ? <RotateCcw className="w-4 h-4" aria-hidden /> : <XCircle className="w-4 h-4" aria-hidden />}
                                    </button>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
            <ConfirmDestructive
                isOpen={Boolean(pending)}
                onClose={() => setPending(null)}
                onConfirm={run}
                title={pending ? confirmText[pending.kind].title : ""}
                description={pending ? confirmText[pending.kind].body(pending.sub) : ""}
                confirmButtonText={pending ? confirmText[pending.kind].cta : ""}
                isDestructive={pending ? confirmText[pending.kind].destructive : false}
            />
        </section>
    );
}
