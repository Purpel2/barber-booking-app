"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { getMyMarketingConsentAction, updateMyMarketingConsentAction, type MyMarketingConsent } from "@/app/(site)/profile/notifications/actions";

type State = { kind: "loading" } | { kind: "guest" } | { kind: "member"; consent: MyMarketingConsent };

/**
 * Sekcja newslettera oparta na zgodzie marketingowej e-mail z konta klienta (tej samej co w ustawieniach).
 * Zalogowany klient włącza zgodę jednym kliknięciem, gość przechodzi do rejestracji z zaznaczoną zgodą.
 */
export default function Newsletter() {
    const [state, setState] = useState<State>({ kind: "loading" });
    const [isPending, startTransition] = useTransition();

    useEffect(() => {
        let alive = true;
        getMyMarketingConsentAction()
            .then((consent) => alive && setState(consent ? { kind: "member", consent } : { kind: "guest" }))
            .catch(() => alive && setState({ kind: "guest" }));
        return () => {
            alive = false;
        };
    }, []);

    const subscribe = () =>
        startTransition(async () => {
            if (state.kind !== "member") return;
            const res = await updateMyMarketingConsentAction({ email: true });
            if (!res.success) return void notify.error(res.message ?? "Nie udało się zapisać zgody.");
            setState({ kind: "member", consent: { ...state.consent, email: true, optedOut: false } });
            notify.success("Zapisano. Nowości i oferty będziemy wysyłać na Twój e-mail.");
        });

    const cta = "inline-flex items-center justify-center gap-2 min-h-12 px-8 bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-headline font-black text-sm tracking-widest uppercase rounded-xl transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background";

    return (
        <section className="py-12 px-6 sm:px-8 text-center bg-surface-container-low border-t border-outline-variant/10">
            <h2 className="font-headline text-4xl sm:text-5xl md:text-6xl font-black uppercase tracking-tighter leading-none mb-6">
                ZAPISZ SIĘ DO <span className="text-primary">NEWSLETTERA</span>
            </h2>
            <p className="text-on-surface-variant text-base sm:text-lg mb-10 max-w-xl mx-auto leading-relaxed">
                Podrzucamy tylko zniżki, porady od naszych barberów i cynk, gdy otwieramy grafik na gorące okresy. Wypisać się możesz jednym kliknięciem w każdej wiadomości.
            </p>

            <div className="min-h-12 flex flex-wrap items-center justify-center gap-3" aria-live="polite">
                {state.kind === "loading" ? null : state.kind === "guest" ? (
                    <>
                        <Link href="/register" className={cta}>
                            Załóż konto i dołącz
                        </Link>
                        <Link href="/login?redirect=/" className="min-h-12 inline-flex items-center px-4 text-sm font-semibold text-on-surface-variant hover:text-primary rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                            Mam konto – zaloguj
                        </Link>
                    </>
                ) : state.consent.email ? (
                    <p className="inline-flex items-center gap-2 text-sm font-bold text-success-fg">
                        <Check className="w-5 h-5" aria-hidden /> Jesteś na liście. Zgodę zmienisz w Ustawieniach konta.
                    </p>
                ) : (
                    <button type="button" onClick={subscribe} disabled={isPending} className={cta}>
                        {isPending ? "Zapisywanie…" : "Zapisz mnie"}
                    </button>
                )}
            </div>
        </section>
    );
}
