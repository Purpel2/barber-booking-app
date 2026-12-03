"use client";

import { CalendarOff } from "lucide-react";
import { blockAppliesTo, blockRange, clipToAxis, isSalonWideBlock } from "@/lib/calendar/block-match";
import { minuteToOffset } from "@/lib/calendar/timeline";
import { isoDayOfWeekFromKey } from "@/lib/settings/opening-hours-shared";
import type { CalendarBlockItem, CalendarSalonData } from "./types";
import { SLOT_HEIGHT } from "./types";

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Blokady obowiązujące w dniu (opcjonalnie: dla barbera). */
export function blocksForDay(blocks: CalendarBlockItem[], dateStr: string, barberId?: string): CalendarBlockItem[] {
    const dayOfWeek = isoDayOfWeekFromKey(dateStr);
    return blocks.filter((b) => blockAppliesTo(b, { dateStr, dayOfWeek, barberId }));
}

/**
 * Blokady czasu na siatce dnia i tygodnia. Blokada przechwytuje kliknięcie (bez tworzenia wizyty w zablokowanym czasie);
 * serwer i tak odrzuca rezerwację w blokadzie.
 * `compactBarberNames`: w widoku tygodnia blokada jednego barbera jako wąski pasek z nazwiskiem w podpowiedzi.
 */
export function BlockOverlay({
    blocks,
    timeline,
    barbers,
    compactBarberBlocks = false,
}: {
    blocks: CalendarBlockItem[];
    timeline: CalendarSalonData["timeline"];
    barbers: CalendarSalonData["barbers"];
    compactBarberBlocks?: boolean;
}) {
    return (
        <>
            {blocks.map((b) => {
                const visible = clipToAxis(blockRange(b), timeline);
                if (!visible) return null;
                const top = minuteToOffset(visible.startMinute, timeline, SLOT_HEIGHT);
                const height = ((visible.endMinute - visible.startMinute) / 15) * SLOT_HEIGHT;
                const range = b.isAllDay ? "cały dzień" : `${hhmm(blockRange(b).startMinute)}–${hhmm(blockRange(b).endMinute)}`;
                const who = isSalonWideBlock(b)
                    ? "cały salon"
                    : barbers.filter((x) => b.barberIds.includes(x.id)).map((x) => x.name).join(", ") || "barber";
                const label = `Blokada: ${b.title}${b.reason ? ` (${b.reason})` : ""} · ${range} · ${who}`;
                const narrow = compactBarberBlocks && !isSalonWideBlock(b);
                return (
                    <div
                        key={b.id}
                        role="note"
                        aria-label={label}
                        title={label}
                        data-testid="calendar-block"
                        onClick={(e) => e.stopPropagation()}
                        style={{ top: `${top}px`, height: `${height}px`, ...(narrow ? { left: "2px", width: "6px" } : { left: "4px", right: "4px" }) }}
                        className={`calendar-block-hatch absolute z-2 rounded-xl border border-dashed border-outline-variant cursor-not-allowed overflow-hidden ${narrow ? "" : "flex items-start gap-1.5 p-1.5 text-on-surface-variant"
                            }`}
                    >
                        {!narrow && (
                            <>
                                <CalendarOff className="w-3.5 h-3.5 shrink-0 text-on-surface-variant mt-px" aria-hidden />
                                <span className="min-w-0 text-xs font-bold leading-tight truncate">{b.title}</span>
                            </>
                        )}
                    </div>
                );
            })}
        </>
    );
}
