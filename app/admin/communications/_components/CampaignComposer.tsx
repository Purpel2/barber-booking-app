"use client";

import { useEffect, useState, useTransition } from "react";
import { BellRing, CalendarClock, FlaskConical, Mail, Send, ShieldCheck, Users } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive";
import { AUDIENCE_PRESETS, type AudiencePreset, type BroadcastChannel } from "@/lib/marketing/audience-presets";
import { previewCampaignAction, sendCampaignAction, sendCampaignTestAction, type CampaignPreview } from "../campaign-actions";
import { CampaignHistory } from "./CampaignHistory";
import { estimateCampaignEta } from "@/lib/marketing/campaign-eta";
import { CAMPAIGN_BATCH_SIZE } from "@/lib/marketing/campaign-constants";

const hm = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" });

const CHANNELS: { id: BroadcastChannel; label: string; icon: typeof BellRing }[] = [
    { id: "IN_APP", label: "W aplikacji", icon: BellRing },
    { id: "EMAIL", label: "E-mail", icon: Mail },
];

/**
 * Kampania do gotowej grupy odbiorców: w aplikacji i e-mailem. Liczba odbiorców
 * (tylko ze zgodą na kanał) widoczna przed wysyłką; wysyłka wymaga potwierdzenia.
 */
export function CampaignComposer({ barbers }: { barbers: { id: string; name: string }[] }) {
    const [preset, setPreset] = useState<AudiencePreset>("ALL_CONSENTED");
    const [barberId, setBarberId] = useState(barbers[0]?.id ?? "");
    const [channels, setChannels] = useState<BroadcastChannel[]>(["IN_APP"]);
    const [title, setTitle] = useState("");
    const [message, setMessage] = useState("");
    const [preview, setPreview] = useState<CampaignPreview | null>(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [scheduleOn, setScheduleOn] = useState(false);
    const [scheduledAt, setScheduledAt] = useState("");
    const [historyKey, setHistoryKey] = useState(0);
    const [lastResult, setLastResult] = useState<{ total: number; scheduled: boolean; remaining: number; inApp: number; email: number } | null>(null);
    const [isTesting, startTesting] = useTransition();

    const sendTest = () =>
        startTesting(async () => {
            const res = await sendCampaignTestAction({ title, message, channels });
            if (res.error) return void notify.error(res.error);
            notify.success(res.email ? `Test wysłany: powiadomienie w aplikacji i e-mail na ${res.email}.` : "Test wysłany: powiadomienie w aplikacji na Twoim koncie.");
        });
    const [isPending, startTransition] = useTransition();

    useEffect(() => {
        let alive = true;
        const t = window.setTimeout(() => {
            previewCampaignAction({ preset, barberId: preset === "BY_BARBER" ? barberId : undefined, channels, message: "" })
                .then((p) => alive && setPreview(p))
                .catch(() => undefined);
        }, 250);
        return () => {
            alive = false;
            window.clearTimeout(t);
        };
    }, [preset, barberId, channels]);

    const totalRecipients = preview ? channels.reduce((acc, c) => acc + preview.recipients[c], 0) : 0;

    const toggleChannel = (c: BroadcastChannel) =>
        setChannels((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));

    const send = async () => {
        setConfirmOpen(false);
        startTransition(async () => {
            const res = await sendCampaignAction({
                preset,
                barberId: preset === "BY_BARBER" ? barberId : undefined,
                channels,
                title,
                message,
                scheduledAt: scheduleOn && scheduledAt ? new Date(scheduledAt).toISOString() : null,
            });
            if (res.error || !res.queued) return void notify.error(res.error ?? "Nie udało się wysłać kampanii.");
            const total = res.queued.IN_APP + res.queued.EMAIL;
            setLastResult({ total, scheduled: Boolean(res.scheduled), remaining: res.remaining ?? 0, inApp: res.queued.IN_APP, email: res.queued.EMAIL });
            if (res.scheduled) notify.success(`Zaplanowano ${total} wiadomości.`);
            else if (res.remaining) {
                const eta = estimateCampaignEta(res.remaining, new Date(), CAMPAIGN_BATCH_SIZE);
                notify.success(
                    `Wysłano ${total - res.remaining}/${total}. Pozostałe ${res.remaining} w kolejce${eta ? `: następna partia ok. ${hm.format(eta.nextRunAt)}, koniec ok. ${hm.format(eta.finishAt)}` : ""}.`
                );
            }
            else notify.success(`Wysłano ${total} wiadomości.`);
            setTitle("");
            setMessage("");
            setScheduleOn(false);
            setScheduledAt("");
            setHistoryKey((k) => k + 1);
        });
    };

    const field = "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-sm rounded-xl px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary";
    const scheduleValid = !scheduleOn || Boolean(scheduledAt);
    const canSend = title.trim() && message.trim() && channels.length > 0 && totalRecipients > 0 && scheduleValid && !isPending;

    return (
        <section className="grid grid-cols-1 xl:grid-cols-[1fr_20rem] gap-4 min-w-0">
            <div className="rounded-2xl border border-surface-container-high bg-surface-container p-4 space-y-4 min-w-0">
                <fieldset className="space-y-2">
                    <legend className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">1. Do kogo</legend>
                    <div role="radiogroup" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                        {AUDIENCE_PRESETS.map((p) => (
                            <button
                                key={p.id}
                                type="button"
                                role="radio"
                                aria-checked={preset === p.id}
                                onClick={() => setPreset(p.id)}
                                className={`min-h-11 text-left rounded-xl border p-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                    preset === p.id ? "border-primary bg-primary/10" : "border-surface-container-high bg-surface-input hover:border-primary/40"
                                }`}
                            >
                                <span className="block text-xs font-bold text-on-surface">{p.label}</span>
                                <span className="block text-xs text-on-surface-variant">{p.description}</span>
                            </button>
                        ))}
                    </div>
                    {preset === "BY_BARBER" && (
                        <label className="block text-xs font-bold text-on-surface">
                            Barber
                            <select value={barberId} onChange={(e) => setBarberId(e.target.value)} className={`${field} mt-1`}>
                                {barbers.map((b) => (
                                    <option key={b.id} value={b.id}>
                                        {b.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                </fieldset>

                <fieldset className="space-y-2">
                    <legend className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">2. Kanały</legend>
                    <div className="flex flex-wrap gap-2">
                        {CHANNELS.map((c) => {
                            const on = channels.includes(c.id);
                            return (
                                <button
                                    key={c.id}
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() => toggleChannel(c.id)}
                                    className={`min-h-11 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                        on ? "border-primary bg-primary/10 text-primary" : "border-surface-container-high bg-surface-input text-on-surface-variant"
                                    }`}
                                >
                                    <c.icon className="w-4 h-4" aria-hidden />
                                    {c.label}
                                    {preview && <span className="tabular-nums">({preview.recipients[c.id]})</span>}
                                </button>
                            );
                        })}
                    </div>
                </fieldset>

                <fieldset className="space-y-2">
                    <legend className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">3. Treść</legend>
                    <label className="block text-xs font-bold text-on-surface">
                        Tytuł (aplikacja i temat e-maila)
                        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className={`${field} mt-1`} />
                    </label>
                    <label className="block text-xs font-bold text-on-surface">
                        Wiadomość
                        <textarea
                            rows={5}
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                            maxLength={459}
                            className="w-full mt-1 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-sm rounded-xl p-3 outline-none"
                        />
                    </label>
                    <p className="text-xs text-on-surface-variant">
                        {message.length}/459 znaków
                    </p>
                </fieldset>

                <fieldset className="space-y-2">
                    <legend className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">4. Kiedy</legend>
                    <div role="radiogroup" aria-label="Termin wysyłki" className="flex flex-wrap gap-2">
                        {[
                            { on: false, label: "Teraz" },
                            { on: true, label: "Zaplanuj" },
                        ].map((o) => (
                            <button
                                key={o.label}
                                type="button"
                                role="radio"
                                aria-checked={scheduleOn === o.on}
                                onClick={() => setScheduleOn(o.on)}
                                className={`min-h-11 px-4 rounded-xl border text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                    scheduleOn === o.on ? "border-primary bg-primary/10 text-primary" : "border-surface-container-high bg-surface-input text-on-surface-variant"
                                }`}
                            >
                                {o.label}
                            </button>
                        ))}
                    </div>
                    {scheduleOn && (
                        <label className="block text-xs font-bold text-on-surface max-w-xs">
                            Data i godzina wysyłki
                            <input
                                type="datetime-local"
                                value={scheduledAt}
                                onChange={(e) => setScheduledAt(e.target.value)}
                                className={`${field} mt-1`}
                                aria-invalid={!scheduleValid}
                            />
                        </label>
                    )}
                </fieldset>
            </div>

            <aside className="rounded-2xl border border-surface-container-high bg-surface-container p-4 space-y-3 h-fit">
                <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-primary" aria-hidden /> Podsumowanie
                </h3>
                <dl className="space-y-1.5 text-xs">
                    <div className="flex justify-between"><dt className="text-on-surface-variant">W grupie</dt><dd className="font-bold text-on-surface tabular-nums">{preview?.audienceSize ?? "…"}</dd></div>
                    <div className="flex justify-between"><dt className="text-on-surface-variant">Wiadomości do wysłania</dt><dd className="font-bold text-on-surface tabular-nums">{preview ? totalRecipients : "…"}</dd></div>
                    {preview && channels.includes("EMAIL") && (
                        <div className="flex justify-between"><dt className="text-on-surface-variant">Pominięci (bez zgody na e-mail)</dt><dd className="tabular-nums text-on-surface">{Math.max(0, preview.audienceSize - preview.recipients.EMAIL)}</dd></div>
                    )}
                </dl>
                <p className="text-xs text-on-surface-variant flex items-start gap-1.5">
                    <ShieldCheck className="w-4 h-4 shrink-0 text-success" aria-hidden />
                    Tylko klienci ze zgodą marketingową na kanał. Każdy e-mail zawiera link „Rezygnacja”.
                </p>
                <button
                    type="button"
                    disabled={!title.trim() || !message.trim() || isTesting}
                    onClick={sendTest}
                    className="w-full min-h-11 rounded-xl border border-surface-container-high text-on-surface text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-surface-container-high disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                    <FlaskConical className="w-4 h-4 text-primary" aria-hidden />
                    {isTesting ? "Wysyłanie testu…" : "Wyślij test do mnie"}
                </button>
                <button
                    type="button"
                    disabled={!canSend}
                    onClick={() => setConfirmOpen(true)}
                    className="w-full min-h-11 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
                >
                    {scheduleOn ? <CalendarClock className="w-4 h-4" aria-hidden /> : <Send className="w-4 h-4" aria-hidden />}
                    {isPending ? "Zapisywanie…" : scheduleOn ? "Zaplanuj kampanię" : "Wyślij kampanię"}
                </button>
            </aside>

            <ConfirmDestructive
                isOpen={confirmOpen}
                onClose={() => setConfirmOpen(false)}
                onConfirm={send}
                title={scheduleOn ? "Zaplanować kampanię?" : "Wysłać kampanię?"}
                description={`${totalRecipients} wiadomości. ${
                    scheduleOn ? "Do chwili wysyłki możesz ją anulować na liście kampanii." : "Wysyłki nie da się cofnąć."
                }`}
                confirmButtonText={scheduleOn ? "Zaplanuj" : "Wyślij"}
                isDestructive={false}
            />

            {lastResult && (
                <div role="status" data-testid="campaign-result" className="xl:col-span-2 rounded-2xl border border-success-border bg-success-bg p-4 text-sm text-on-surface space-y-1">
                    <p className="font-bold">
                        {lastResult.scheduled ? `Zaplanowano ${lastResult.total} wiadomości.` : `Wysłano ${lastResult.total - lastResult.remaining} z ${lastResult.total} wiadomości.`}
                    </p>
                    <p className="text-on-surface-variant">
                        W aplikacji: {lastResult.inApp} · e-mail: {lastResult.email}. Kampania trafia wyłącznie do klientów – w Twoich powiadomieniach jej nie zobaczysz (użyj „Wyślij test do mnie”).
                        Postęp i błędy dostarczenia: historia kampanii poniżej oraz zakładka „Dziennik doręczeń”.
                    </p>
                </div>
            )}

            <div className="xl:col-span-2 min-w-0">
                <CampaignHistory refreshKey={historyKey} />
            </div>
        </section>
    );
}
