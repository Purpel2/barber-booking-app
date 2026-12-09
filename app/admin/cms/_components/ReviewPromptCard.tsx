"use client";

import { REVIEW_PROMPT_COOLDOWN_DAYS } from "@/lib/reviews/prompt-policy";
import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { useState, useTransition } from "react";
import { MessageSquareHeart } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { updateReviewPromptSettingsAction, type ReviewPromptSettings } from "../actions";

/** Automatyczna prośba o opinię Google po rozliczonej wizycie (e-mail, tylko klienci ze zgodą marketingową). */
export function ReviewPromptCard({ initial }: { initial: ReviewPromptSettings }) {
    const [settings, setSettings] = useState(initial);
    const [isPending, startTransition] = useTransition();

    const save = () =>
        startTransition(async () => {
            const res = await updateReviewPromptSettingsAction(settings);
            if (res.error) return void notify.error(res.error);
            notify.success(settings.enabled ? "Prośby o opinię włączone." : "Ustawienia zapisane.");
        });

    const field = "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary";

    return (
        <section className="rounded-2xl border border-surface-container-high bg-surface-container p-4 space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                <MessageSquareHeart className="w-4 h-4 text-primary" aria-hidden /> Prośba o opinię po wizycie
            </h2>
            <label className="min-h-11 flex items-start gap-2.5 cursor-pointer">
                <Checkbox bare checked={settings.enabled} onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })} className="mt-0.5" />
                <span className="text-xs text-on-surface">
                    Wysyłaj e-mail z linkiem do opinii Google po rozliczonej wizycie
                    <span className="block text-on-surface-variant">
                        Najwyżej raz na {REVIEW_PROMPT_COOLDOWN_DAYS} dni na klienta, nigdy po wystawionej opinii ani po wizycie ze zwrotem. Tylko klientom ze zgodą na e-maile marketingowe, z linkiem rezygnacji. Wysyłka razem z automatycznymi przypomnieniami.
                    </span>
                </span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_10rem] gap-3">
                <label className="text-xs font-bold text-on-surface">
                    Link do opinii Google
                    <input value={settings.googleReviewUrl} onChange={(e) => setSettings({ ...settings, googleReviewUrl: e.target.value })} placeholder="https://g.page/r/…/review" className={`${field} mt-1`} />
                </label>
                <label className="text-xs font-bold text-on-surface">
                    Po ilu godzinach
                    <input type="number" min={1} max={72} value={settings.delayHours} onChange={(e) => setSettings({ ...settings, delayHours: Number(e.target.value) })} className={`${field} mt-1 tabular-nums`} />
                </label>
            </div>
            <button type="button" onClick={save} disabled={isPending} className="inline-flex min-h-11 px-4 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold disabled:opacity-50 cursor-pointer transition-colors items-center justify-center">
                {isPending ? "Zapisywanie…" : "Zapisz"}
            </button>
        </section>
    );
}
