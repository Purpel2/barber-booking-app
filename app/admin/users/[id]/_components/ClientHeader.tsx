"use client";

import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { noShowTone } from "@/lib/ui/status-tones";
import { useState, useTransition } from "react";
import { CalendarPlus, Calendar, TicketPercent, Lock, Mail, MessageSquare, Pencil, Phone, ShieldAlert, ShieldCheck, Sparkles, Unlock } from "lucide-react";
import { Avatar } from "@/lib/ui/Avatar";
import { notify } from "@/lib/ui/notify";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive";
import type { UserProfile360Data } from "../../actions";
import { expireClientOutdatedNoShowAction, toggleBlockUser, toggleClientNoShowBypassAction } from "../../actions";
import { StrikeEditorModal } from "../../_components/StrikeEditorModal";
import { btn, fmtDate } from "./format";

type SetProfile = React.Dispatch<React.SetStateAction<UserProfile360Data>>;

/** Nagłówek karty: dane kontaktowe, szybkie akcje, status No-Show (limit z ustawień). */
export function ClientHeader({ profile, setProfile, onMessage, onRebook, onDiscountCode }: { profile: UserProfile360Data; setProfile: SetProfile; onMessage: () => void; onRebook: () => void; onDiscountCode?: () => void }) {
    const [isPending, startTransition] = useTransition();
    const [confirm, setConfirm] = useState<"block" | null>(null);
    const [strikesOpen, setStrikesOpen] = useState(false);
    const limit = profile.noShowLimit;

    const run = (fn: () => Promise<void>) => startTransition(fn);

    const toggleBlock = () =>
        run(async () => {
            const res = await toggleBlockUser(profile.id);
            if (res.error) return void notify.error(res.error);
            notify.success(res.isBlocked ? "Konto zablokowane." : "Konto odblokowane.");
            setProfile((p) => ({ ...p, isBlocked: Boolean(res.isBlocked) }));
        });

    const toggleBypass = () =>
        run(async () => {
            const res = await toggleClientNoShowBypassAction(profile.id);
            if (res.error) return void notify.error(res.error);
            notify.success(res.noShowBypass ? "Klient zaufany: bez przedpłaty i blokad No-Show." : "Wyłączono status klienta zaufanego.");
            setProfile((p) => ({ ...p, noShowBypass: Boolean(res.noShowBypass), isBlocked: res.noShowBypass ? false : p.isBlocked }));
        });

    const expireOutdated = () =>
        run(async () => {
            const res = await expireClientOutdatedNoShowAction(profile.id);
            if (res.error) return void notify.error(res.error);
            notify.success("Przedawnione ostrzeżenia wygaszone.");
            setProfile((p) => ({ ...p, noShowCount: 0, lastNoShowAt: null, isNoShowExpired: false, noShowDaysRemaining: 0, isBlocked: false }));
        });

    const strikesTone =
        limit > 0 && profile.noShowCount >= limit && !profile.noShowBypass ? "border-danger-border bg-danger-bg" : "border-surface-container-high bg-surface-container-low";
    const phoneHref = profile.phone ? `tel:${profile.phone.replace(/\s+/g, "")}` : null;

    return (
        <header className="rounded-2xl border border-surface-container-high bg-surface-container p-4 sm:p-6 space-y-4 min-w-0">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0">
                    <Avatar seed={profile.id} src={profile.avatarUrl} name={profile.fullName} size="xl" shape="rounded" />
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h1 className="text-xl font-headline font-bold text-on-surface wrap-break-word">{profile.fullName}</h1>
                            {profile.isVip && (
                                <span className="px-2 py-0.5 rounded-xl text-xs font-bold bg-primary text-on-primary inline-flex items-center gap-1">
                                    <Sparkles className="w-3 h-3" aria-hidden /> VIP{profile.vipPlanName ? ` · ${profile.vipPlanName}` : ""}
                                </span>
                            )}
                            {profile.isBlocked && <StatusBadge tone="danger">Zablokowany</StatusBadge>}
                            {profile.isArchived && <StatusBadge tone="muted">Zarchiwizowany</StatusBadge>}
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-on-surface-variant mt-1.5">
                            {profile.email && <span className="inline-flex items-center gap-1.5 break-all"><Mail className="w-3.5 h-3.5 text-primary" aria-hidden />{profile.email}</span>}
                            {profile.phone && <span className="inline-flex items-center gap-1.5 tabular-nums"><Phone className="w-3.5 h-3.5 text-primary" aria-hidden />{profile.phone}</span>}
                            <span className="inline-flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" aria-hidden />Klient od {fmtDate(profile.createdAt)}</span>
                        </div>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    {!profile.isArchived && !profile.isBlocked && profile.retention.lastVisitAt && (
                        <button type="button" onClick={onRebook} className={`${btn} ${profile.retention.isDueForRebook ? "bg-primary text-on-primary" : "bg-surface-input border border-surface-container-high text-on-surface"}`}>
                            <CalendarPlus className="w-4 h-4" aria-hidden /> Umów ponownie
                        </button>
                    )}
                    {phoneHref && (
                        <a href={phoneHref} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                            <Phone className="w-4 h-4 text-primary" aria-hidden /> Zadzwoń
                        </a>
                    )}
                    {onDiscountCode && !profile.isArchived && profile.email && (
                        <button type="button" onClick={onDiscountCode} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`} data-testid="client-discount-code">
                            <TicketPercent className="w-4 h-4 text-primary" aria-hidden /> Kod rabatowy
                        </button>
                    )}
                    {!profile.isArchived && (
                        <button type="button" onClick={onMessage} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                            <MessageSquare className="w-4 h-4 text-primary" aria-hidden /> Wiadomość
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => (profile.isBlocked ? toggleBlock() : setConfirm("block"))}
                        disabled={isPending || profile.isArchived}
                        className={`${btn} border ${profile.isBlocked ? "bg-success-bg text-success-fg border-success-border" : "bg-surface-input text-on-surface-variant border-surface-container-high hover:text-danger-fg hover:border-danger-border"}`}
                    >
                        {profile.isBlocked ? <Unlock className="w-4 h-4" aria-hidden /> : <Lock className="w-4 h-4" aria-hidden />}
                        {profile.isBlocked ? "Odblokuj" : "Zablokuj"}
                    </button>
                </div>
            </div>

            <div className={`rounded-xl border p-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs ${strikesTone}`}>
                <div className="flex flex-wrap items-center gap-2 text-on-surface">
                    {profile.noShowCount > 0 && !profile.noShowBypass ? <ShieldAlert className="w-4 h-4 text-danger" aria-hidden /> : <ShieldCheck className="w-4 h-4 text-success" aria-hidden />}
                    <span className="font-bold">Nieobecności</span>
                    <StatusBadge tone={noShowTone(profile.noShowCount, limit)} className="tabular-nums">{profile.noShowCount}/{limit}</StatusBadge>
                    {profile.lastNoShowAt && <span className="text-on-surface-variant">· ostatnie {fmtDate(profile.lastNoShowAt)}</span>}
                    {profile.isNoShowExpired ? (
                        <span className="text-success-fg font-bold">· przedawnione (ponad 60 dni)</span>
                    ) : profile.noShowDaysRemaining && profile.noShowCount > 0 ? (
                        <span className="text-on-surface-variant">· wygasa za {profile.noShowDaysRemaining} dni</span>
                    ) : null}
                    {profile.noShowBypass && <span className="text-warning-fg font-bold">· klient zaufany</span>}
                </div>
                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={toggleBypass}
                        disabled={isPending}
                        aria-pressed={profile.noShowBypass}
                        className={`${btn} border ${profile.noShowBypass ? "bg-warning-bg text-warning-fg border-warning-border" : "bg-surface-input text-on-surface-variant border-surface-container-high"}`}
                        title="Klient zaufany: bez wymogu przedpłaty i blokad nieobecności"
                    >
                        <Sparkles className="w-4 h-4" aria-hidden /> Klient zaufany: {profile.noShowBypass ? "tak" : "nie"}
                    </button>
                    {profile.isNoShowExpired && (
                        <button type="button" onClick={expireOutdated} disabled={isPending} className={`${btn} bg-success-bg text-success-fg border border-success-border`}>
                            Wyczyść przedawnione
                        </button>
                    )}
                    <button type="button" onClick={() => setStrikesOpen(true)} disabled={isPending} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                        <Pencil className="w-4 h-4 text-primary" aria-hidden /> Edytuj ostrzeżenia
                    </button>
                </div>
            </div>

            <ConfirmDestructive
                isOpen={confirm !== null}
                onClose={() => setConfirm(null)}
                onConfirm={async () => {
                    setConfirm(null);
                    toggleBlock();
                }}
                title="Zablokować konto?"
                description={`${profile.fullName} nie będzie mógł rezerwować wizyt online.`}
                confirmButtonText="Zablokuj"
                isDestructive
            />
            <StrikeEditorModal
                userId={strikesOpen ? profile.id : null}
                onClose={() => setStrikesOpen(false)}
                onChanged={({ count, isBlocked }) =>
                    setProfile((p) => ({ ...p, noShowCount: count, isBlocked, ...(count === 0 ? { lastNoShowAt: null, isNoShowExpired: false, noShowDaysRemaining: 0 } : {}) }))
                }
            />
        </header>
    );
}
