"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ShieldAlert, ShieldCheck, Lock } from "lucide-react";
import type { NoShowEvaluation } from "@/lib/reservations/no-show";
import { formatDate } from "@/lib/format";

type Tone = "clear" | "flagged" | "blocked";

const TONES: Record<Tone, { cls: string; Icon: typeof ShieldCheck }> = {
    clear: { cls: "border-outline-variant/40 text-on-surface-variant bg-surface-container", Icon: ShieldCheck },
    flagged: { cls: "border-warning-border text-warning-fg bg-warning-bg", Icon: ShieldAlert },
    blocked: { cls: "border-danger-border text-danger-fg bg-danger-bg", Icon: Lock },
};

const strikesLabel = (n: number) => `${n} ${n === 1 ? "ostrzeżenie" : n < 5 ? "ostrzeżenia" : "ostrzeżeń"}`;

/**
 * Dyskretny status konta obok imienia klienta.
 * Szczegóły zasad nieobecności w okienku otwieranym kliknięciem lub dotknięciem; Esc i kliknięcie poza okienkiem je zamykają.
 */
export function AccountStatusBadge({ evaluation }: { evaluation: NoShowEvaluation | null }) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const panelId = useId();

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
        const onDown = (e: PointerEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        window.addEventListener("keydown", onKey);
        window.addEventListener("pointerdown", onDown);
        return () => {
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("pointerdown", onDown);
        };
    }, [open]);

    const strikes = evaluation?.effectiveStrikes ?? 0;
    const max = evaluation?.maxStrikes ?? 3;
    const tone: Tone = evaluation?.isBlocked ? "blocked" : strikes > 0 && !evaluation?.isBypassed ? "flagged" : "clear";
    const label = tone === "blocked" ? "Rezerwacje wstrzymane" : tone === "flagged" ? strikesLabel(strikes) : "Konto aktywne";
    const { cls, Icon } = TONES[tone];

    return (
        <div ref={ref} className="relative inline-block">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                aria-controls={panelId}
                className={`inline-flex items-center gap-1.5 min-h-11 sm:min-h-8 px-3 rounded-xl border text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${cls}`}
            >
                <Icon className="w-3.5 h-3.5" aria-hidden />
                <span>Status konta: {label}</span>
            </button>
            {open && (
                <div
                    id={panelId}
                    role="dialog"
                    aria-label="Status konta i zasady nieobecności"
                    className="fixed inset-x-4 top-24 z-40 sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mt-2 sm:w-80 rounded-2xl border border-surface-container-high bg-surface-container-lowest p-4 shadow-2xl text-sm space-y-2"
                >
                    <p className="font-bold text-on-surface">{evaluation?.statusLabel ?? "Wzorowy profil"}</p>
                    {evaluation?.statusDescription && <p className="text-on-surface-variant">{evaluation.statusDescription}</p>}
                    {tone === "flagged" && evaluation?.expiresAt && (
                        <p className="text-on-surface-variant">
                            Najbliższe ostrzeżenie wygasa <strong className="text-on-surface">{formatDate(evaluation.expiresAt, "d MMMM yyyy")}</strong>.
                        </p>
                    )}
                    <p className="text-xs text-on-surface-variant">
                        Nieobecność bez odwołania to ostrzeżenie. Przy {max} {max === 1 ? "ostrzeżeniu" : "ostrzeżeniach"} rezerwacja wymaga płatności online. Ostrzeżenia wygasają automatycznie.
                    </p>
                    {tone === "blocked" && (
                        <Link href="/contact" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">
                            Skontaktuj się z salonem
                        </Link>
                    )}
                </div>
            )}
        </div>
    );
}
