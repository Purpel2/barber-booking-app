"use client";

import { format } from "date-fns";
import { minutesToTimeString } from "@/lib/time-utils";
import type { CalendarAppointmentItem } from "./types";

/**
 * Pasmo wizyt zaczynających się przed początkiem lub po końcu osi kalendarza.
 * Każda wizyta jest przyciskiem otwierającym AppointmentSheet; kolumny są wyrównane z siatką.
 */
export function OutOfAxisBand({
    position,
    boundaryMinute,
    gridTemplateColumns,
    columns,
    onSelect,
}: {
    position: "before" | "after";
    boundaryMinute: number;
    gridTemplateColumns: string;
    columns: { key: string; items: CalendarAppointmentItem[] }[];
    onSelect: (apt: CalendarAppointmentItem) => void;
}) {
    const total = columns.reduce((acc, c) => acc + c.items.length, 0);
    if (total === 0) return null;
    const label = `${total} ${total === 1 ? "wizyta" : total < 5 ? "wizyty" : "wizyt"} ${position === "before" ? "przed" : "po"} ${minutesToTimeString(boundaryMinute)}`;

    return (
        <div
            className={`grid bg-warning-bg/40 ${position === "before" ? "border-b" : "border-t"} border-warning-border`}
            style={{ gridTemplateColumns }}
            role="region"
            aria-label={`Poza siatką: ${label}`}
        >
            <div className="px-1 py-2 border-r border-surface-container-high/60 text-xs font-bold text-warning-fg text-center leading-tight">
                Poza siatką
            </div>
            {columns.map((c) => (
                <div key={c.key} className="p-1.5 border-r border-surface-container-high/60 last:border-r-0 flex flex-col gap-1 min-w-0">
                    {c.items.map((apt) => (
                        <button
                            key={apt.id}
                            type="button"
                            onClick={() => onSelect(apt)}
                            className="min-h-11 w-full min-w-0 rounded-xl border border-warning-border bg-surface-container px-2 text-left text-xs flex items-center gap-1.5 cursor-pointer hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <span className="tabular-nums font-bold text-primary shrink-0">{format(new Date(apt.startTime), "HH:mm")}</span>
                            <span className="truncate min-w-0 text-on-surface">{apt.user.fullName}</span>
                        </button>
                    ))}
                </div>
            ))}
        </div>
    );
}
