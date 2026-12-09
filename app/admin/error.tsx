"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";
import Link from "next/link";
import { isForbiddenError } from "@/lib/auth/forbidden-error";
import { AccessDeniedPanel } from "./_components/AccessDeniedPanel";

interface AdminErrorProps {
    error: Error & { digest?: string };
    reset: () => void;
}

/**
 * Globalny komponent obsługi błędów w strefie panelu administratora.
 * Zapewnia czytelny komunikat, logowanie diagnostyczne i możliwość ponowienia operacji.
 */
export default function AdminError({ error, reset }: AdminErrorProps) {
    useEffect(() => {
        if (!isForbiddenError(error)) console.error("[AdminPanel] Wystąpił nieobsłużony błąd interfejsu:", error);
    }, [error]);

    if (isForbiddenError(error)) return <AccessDeniedPanel />;

    return (
        <div className="min-h-[60vh] flex items-center justify-center p-4">
            <div role="alert" className="w-full max-w-lg bg-surface-container border border-danger/30 rounded-2xl p-6 sm:p-8 shadow-2xl text-center space-y-5">
                <div className="w-14 h-14 rounded-2xl bg-danger/15 border border-danger/30 flex items-center justify-center text-danger mx-auto shadow-inner">
                    <AlertTriangle className="w-7 h-7" aria-hidden />
                </div>

                <div className="space-y-2">
                    <h2 className="font-headline font-bold text-xl text-on-surface">
                        Wystąpił nieoczekiwany problem
                    </h2>
                    <p className="text-xs text-on-surface-variant max-w-sm mx-auto leading-relaxed">
                        Nie udało się załadować zawartości wybranego modułu. Możesz spróbować ponownie lub wrócić do pulpitu.
                    </p>
                    {error.digest && (
                        <p className="text-xs text-on-surface-variant tabular-nums">Kod zgłoszenia: {error.digest}</p>
                    )}
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <button
                        type="button"
                        onClick={() => reset()}
                        className="w-full sm:w-auto min-h-11 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                        <RotateCcw className="w-4 h-4" />
                        <span>Spróbuj ponownie</span>
                    </button>

                    <Link
                        href="/admin"
                        className="w-full sm:w-auto min-h-11 px-5 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-semibold text-xs flex items-center justify-center gap-2 transition-colors border border-surface-container-highest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        <Home className="w-4 h-4" />
                        <span>Wróć do pulpitu</span>
                    </Link>
                </div>
            </div>
        </div>
    );
}
