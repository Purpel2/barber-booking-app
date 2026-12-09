"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";

/**
 * Wspólna karta błędu tras. Treść błędu nie jest wyświetlana (w produkcji Next.js ją ukrywa).
 * Kod `digest` pozwala odnaleźć wpis w logach serwera.
 */
export function RouteErrorCard({
    title,
    description,
    digest,
    onRetry,
    homeHref,
    homeLabel,
    children,
}: {
    title: string;
    description: string;
    digest?: string;
    onRetry: () => void;
    homeHref: string;
    homeLabel: string;
    /** Dodatkowa treść pod opisem (np. telefon salonu). */
    children?: ReactNode;
}) {
    return (
        <div className="min-h-[60vh] w-full flex items-center justify-center px-4 py-10">
            <div role="alert" className="w-full max-w-lg bg-surface-container border border-danger/30 rounded-2xl p-6 sm:p-8 shadow-2xl text-center space-y-5">
                <div className="w-14 h-14 rounded-2xl bg-danger/15 border border-danger/30 flex items-center justify-center text-danger mx-auto">
                    <AlertTriangle className="w-7 h-7" aria-hidden />
                </div>
                <div className="space-y-2">
                    <h1 className="font-headline font-bold text-xl text-on-surface">{title}</h1>
                    <p className="text-sm text-on-surface-variant max-w-sm mx-auto leading-relaxed">{description}</p>
                    {digest && <p className="text-xs text-on-surface-variant tabular-nums">Kod zgłoszenia: {digest}</p>}
                </div>
                {children}
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <button
                        type="button"
                        onClick={onRetry}
                        className="w-full sm:w-auto min-h-11 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                        <RotateCcw className="w-4 h-4" aria-hidden />
                        <span>Spróbuj ponownie</span>
                    </button>
                    <Link
                        href={homeHref}
                        className="w-full sm:w-auto min-h-11 px-5 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors border border-surface-container-highest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        <Home className="w-4 h-4" aria-hidden />
                        <span>{homeLabel}</span>
                    </Link>
                </div>
            </div>
        </div>
    );
}
