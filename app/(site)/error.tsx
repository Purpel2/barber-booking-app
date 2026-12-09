"use client";

import { useEffect } from "react";
import { RouteErrorCard } from "@/app/components/errors/RouteErrorCard";

/** Błąd renderowania na stronie publicznej: nawigacja i stopka zostają, zastępowana jest tylko treść strony. */
export default function SiteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    useEffect(() => {
        console.error("[Site] Nieobsłużony błąd strony:", error);
    }, [error]);

    return (
        <RouteErrorCard
            title="Nie udało się wczytać strony"
            description="Coś poszło nie tak po naszej stronie. Spróbuj ponownie za chwilę – Twoje rezerwacje są bezpieczne."
            digest={error.digest}
            onRetry={reset}
            homeHref="/"
            homeLabel="Strona główna"
        />
    );
}
