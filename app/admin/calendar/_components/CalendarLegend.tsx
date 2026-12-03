"use client";

import { AlertTriangle } from "lucide-react";
import type { ColorMode } from "./types";
import { BARBER_TONES, STATUS_TONES, type StatusToneKey } from "./appointment-tones";

interface CalendarLegendProps {
    colorMode: ColorMode;
    barbers?: { id: string; name: string }[];
}

const STATUS_ORDER: StatusToneKey[] = ["CONFIRMED", "PENDING_ONLINE", "COMPLETED", "NO_SHOW", "CANCELLED"];

/** Legenda kalendarza — kolory pochodzą z tego samego modułu co kafle (appointment-tones). */
export function CalendarLegend({ colorMode, barbers = [] }: CalendarLegendProps) {
    if (colorMode !== "status" && colorMode !== "barber") return null;
    return (
        <div className="flex flex-wrap items-center gap-3 px-4 py-2 bg-surface-container-high/40 rounded-xl border border-surface-container-high/60 text-xs" data-testid="calendar-legend">
            <span className="font-bold text-on-surface-variant uppercase text-xs tracking-wider">
                {colorMode === "status" ? "Legenda (Status):" : "Legenda (Personel):"}
            </span>
            {colorMode === "status"
                ? STATUS_ORDER.map((key) => (
                      <div key={key} className="flex items-center gap-1.5">
                          <span className={`w-2.5 h-2.5 rounded-full ${STATUS_TONES[key].dot}`} aria-hidden />
                          <span className="text-on-surface">{STATUS_TONES[key].label}</span>
                      </div>
                  ))
                : barbers.map((b, idx) => (
                      <div key={b.id} className="flex items-center gap-1.5">
                          <span className={`w-2.5 h-2.5 rounded-full ${BARBER_TONES[idx % BARBER_TONES.length].dot}`} aria-hidden />
                          <span className="text-on-surface">{b.name}</span>
                      </div>
                  ))}
            <div className="flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-danger-fg" aria-hidden />
                <span className="text-on-surface">Nierozliczona (po czasie)</span>
            </div>
            <div className="flex items-center gap-1.5">
                <span className="calendar-block-hatch w-4 h-2.5 rounded-sm border border-dashed border-outline-variant" />
                <span className="text-on-surface-variant">Blokada czasu</span>
            </div>
        </div>
    );
}
