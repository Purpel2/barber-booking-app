"use client";

import { BrandName } from "@/lib/ui/BrandMark";
import { EmergencyContact } from "@/lib/ui/EmergencyContact";
import { useEffect } from "react";
import "./globals.css";

/**
 * Obsługa błędu w RootLayout lub poza segmentami z własnym error.tsx.
 * Zastępuje cały dokument, więc renderuje własne <html>/<body> i nie zależy od czcionek ani providerów.
 * Pokazuje telefon salonu ze zmiennej środowiskowej, bo baza może być wtedy niedostępna.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    useEffect(() => {
        console.error("[GlobalError] Krytyczny błąd aplikacji:", error);
    }, [error]);

    return (
        <html lang="pl">
            <body className="min-h-dvh bg-background text-on-background font-body flex items-center justify-center px-4">
                <main role="alert" className="w-full max-w-md bg-surface-container border border-danger/30 rounded-2xl p-8 text-center space-y-4">
                    <p className="font-headline text-2xl font-extrabold tracking-eyebrow"><BrandName /></p>
                    <h1 className="font-headline text-xl font-bold text-on-surface">Aplikacja napotkała błąd</h1>
                    <p className="text-sm text-on-surface-variant leading-relaxed">
                        Odśwież stronę. Jeśli problem wraca, zadzwoń do salonu – chętnie pomożemy z rezerwacją.
                    </p>
                    <EmergencyContact />
                    {error.digest && <p className="text-xs text-on-surface-variant tabular-nums">Kod zgłoszenia: {error.digest}</p>}
                    <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
                        <button
                            type="button"
                            onClick={reset}
                            className="inline-flex min-h-11 px-5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-bold text-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background transition-colors items-center justify-center"
                        >
                            Spróbuj ponownie
                        </button>
                        <button
                            type="button"
                            onClick={() => window.location.assign("/")}
                            className="min-h-11 px-5 rounded-xl border border-outline-variant text-on-surface font-semibold text-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            Strona główna
                        </button>
                    </div>
                </main>
            </body>
        </html>
    );
}
