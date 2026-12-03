"use client";

import { useEffect, useState, useTransition } from "react";
import { BellRing, Check } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { getMyMarketingConsentAction, updateMyMarketingConsentAction, type MyMarketingConsent } from "@/app/(site)/profile/notifications/actions";

/**
 * Preferencje komunikacji klienta, zapisywane w bazie.
 * Wiadomości serwisowe (przypomnienia, potwierdzenia, paragony) są zawsze wysyłane — nie mają przełączników.
 */
export function MarketingConsentPanel() {
    const [state, setState] = useState<MyMarketingConsent | null>(null);
    const [isPending, startTransition] = useTransition();

    useEffect(() => {
        let cancelled = false;
        getMyMarketingConsentAction().then((c) => {
            if (!cancelled) setState(c);
        });
        return () => {
            cancelled = true;
        };
    }, []);

    const toggle = (key: "email" | "review") => {
        if (!state) return;
        const next = { email: state.email, review: state.review, [key]: !state[key] };
        setState({ ...state, ...next, optedOut: next.email || next.review ? false : state.optedOut });
        startTransition(async () => {
            const res = await updateMyMarketingConsentAction(next);
            if (!res.success) {
                notify.error(res.message ?? "Nie udało się zapisać.");
                setState(state);
            } else notify.success("Zapisano preferencje.");
        });
    };

    const rows: { key: "email" | "review"; label: string; desc: string; available: boolean }[] = [
        { key: "email", label: "Oferty i nowości", desc: "Promocje, nowe usługi i nowości Klubu VIP. Każdy e-mail ma link rezygnacji.", available: Boolean(state?.hasEmail) },
        { key: "review", label: "Prośba o opinię po wizycie", desc: "Jeden e-mail po wizycie, nie częściej niż co pół roku.", available: Boolean(state?.hasEmail) },
    ];

    return (
        <div className="space-y-4">
            <div className="rounded-xl border border-surface-container-high bg-surface-container-low p-3.5 space-y-1.5">
                <p className="text-xs font-bold text-on-surface flex items-center gap-1.5"><BellRing className="w-4 h-4 text-primary" aria-hidden />Zawsze wysyłane</p>
                <ul className="text-xs text-on-surface-variant space-y-1">
                    {["Potwierdzenie rezerwacji i zmiany terminu", "Przypomnienie o wizycie (24 h i 2 h przed)", "Paragony i informacje o płatnościach Klubu VIP"].map((t) => (
                        <li key={t} className="flex items-start gap-1.5"><Check className="w-3.5 h-3.5 text-success shrink-0 mt-0.5" aria-hidden />{t}</li>
                    ))}
                </ul>
            </div>
            <div className="space-y-2">
                <p className="text-xs font-bold text-on-surface">E-maile za Twoją zgodą</p>
                {rows.map((r) => {
                    const on = Boolean(state?.[r.key]);
                    const disabled = !state || isPending || !r.available;
                    return (
                        <div key={r.key} className="flex items-center justify-between gap-3 rounded-xl border border-surface-container-high bg-surface-container-low p-3">
                            <div className="min-w-0">
                                <p className="text-xs font-semibold text-on-surface">{r.label}</p>
                                <p className="text-xs text-on-surface-variant">{r.available || !state ? r.desc : "Dodaj adres e-mail, aby włączyć."}</p>
                            </div>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={on}
                                aria-label={r.label}
                                disabled={disabled}
                                onClick={() => toggle(r.key)}
                                className="min-h-11 min-w-11 inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                <span className={`w-10 h-6 rounded-full p-0.5 flex items-center transition-colors ${on ? "bg-primary" : "bg-surface-container-high"}`}>
                                    <span className={`w-5 h-5 rounded-full bg-background transition-transform ${on ? "translate-x-4" : "translate-x-0"}`} />
                                </span>
                            </button>
                        </div>
                    );
                })}
                {state && !state.email && !state.review && <p className="text-xs text-on-surface-variant">Nie otrzymujesz e-maili poza wiadomościami o Twoich wizytach.</p>}
            </div>
        </div>
    );
}
