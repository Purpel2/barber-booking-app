"use client";

import { useEffect } from "react";
import { RouteErrorCard } from "@/app/components/errors/RouteErrorCard";
import { isForbiddenError } from "@/lib/auth/forbidden-error";

/** Błąd na stanowisku barbera: nawigacja zostaje, zastępowany jest tylko widok. */
export default function StaffError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    const forbidden = isForbiddenError(error);
    useEffect(() => {
        if (!forbidden) console.error("[Staff] Nieobsłużony błąd stanowiska:", error);
    }, [error, forbidden]);

    return (
        <RouteErrorCard
            title={forbidden ? "Brak uprawnień do tej operacji" : "Stanowisko chwilowo niedostępne"}
            description={
                forbidden
                    ? "Twoje konto nie ma uprawnień do tego widoku. Jeśli powinno, poproś właściciela salonu o ich nadanie."
                    : "Nie udało się wczytać danych fotela. Sprawdź połączenie z siecią i spróbuj ponownie – zapisane zmiany nie zostały utracone."
            }
            digest={error.digest}
            onRetry={reset}
            homeHref="/staff/my-chair"
            homeLabel="Mój fotel"
        />
    );
}
