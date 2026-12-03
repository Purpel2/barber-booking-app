"use client";

import { useEffect, useState } from "react";
import { Timer } from "lucide-react";

/**
 * Licznik trwającej wizyty: czas od faktycznego startu i znacznik przekroczenia zaplanowanej długości.
 * Odświeżanie co 15 s.
 */
export function VisitTimer({ startedAt, plannedMinutes }: { startedAt: string; plannedMinutes: number }) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const id = window.setInterval(() => setNow(Date.now()), 15_000);
        return () => window.clearInterval(id);
    }, []);

    const elapsed = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 60_000));
    const over = elapsed - plannedMinutes;
    const fmt = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`);

    return (
        <div
            role="timer"
            aria-live="off"
            aria-label={`Trwa ${fmt(elapsed)} z zaplanowanych ${plannedMinutes} min${over > 0 ? `, przekroczono o ${fmt(over)}` : ""}`}
            className={`inline-flex items-center gap-2 rounded-xl border px-3 min-h-11 text-sm font-semibold tabular-nums ${
                over > 0 ? "border-warning-border bg-warning-bg text-warning-fg" : "border-outline-variant/40 bg-surface-container text-on-surface"
            }`}
        >
            <Timer className="w-4 h-4" aria-hidden />
            <span>
                {fmt(elapsed)} <span className="font-normal text-on-surface-variant">/ {plannedMinutes} min</span>
            </span>
            {over > 0 && <span className="rounded-lg bg-warning px-2 py-0.5 text-xs font-bold text-background">+{fmt(over)}</span>}
        </div>
    );
}
