"use client";

import { Switch } from "@/app/admin/_kit/ui/Switch";
import { Clock } from "lucide-react";
import { Card } from "@/app/admin/_kit/ui";
import { WEEKDAY_LABELS, hhmmToMinute, minuteToHHMM, type OpeningHour } from "@/lib/settings/opening-hours-shared";

/** Godziny otwarcia per dzień tygodnia — zewnętrzna granica kalendarza, grafików i rezerwacji online. */
export function OpeningHoursEditor({ value, onChange }: { value: OpeningHour[]; onChange: (next: OpeningHour[]) => void }) {
    const set = (dow: number, patch: Partial<OpeningHour>) => onChange(value.map((h) => (h.dayOfWeek === dow ? { ...h, ...patch } : h)));
    const copyMondayToWeekdays = () => {
        const mon = value.find((h) => h.dayOfWeek === 1)!;
        onChange(value.map((h) => (h.dayOfWeek >= 2 && h.dayOfWeek <= 5 ? { ...h, isOpen: mon.isOpen, openMinute: mon.openMinute, closeMinute: mon.closeMinute } : h)));
    };
    const input =
        "min-h-11 w-28 bg-surface-input border border-surface-container-high rounded-xl px-2 text-xs text-on-surface outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40";

    return (
        <Card variant="default" padding="lg">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-surface-container-high mb-4">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                        <Clock className="w-5 h-5" aria-hidden />
                    </div>
                    <div>
                        <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">Godziny otwarcia</h2>
                        <span className="text-xs text-on-surface-variant">Grafik barbera i rezerwacje online są przycinane do tych godzin.</span>
                    </div>
                </div>
                <button type="button" onClick={copyMondayToWeekdays} className="min-h-11 px-3 rounded-xl text-xs font-bold bg-surface-input border border-surface-container-high text-on-surface cursor-pointer">
                    Kopiuj poniedziałek na Wt–Pt
                </button>
            </div>
            <ul className="divide-y divide-surface-container-high">
                {value.map((h) => (
                    <li key={h.dayOfWeek} className="py-2 flex flex-wrap items-center gap-3">
                        <span className="w-28 text-xs font-bold text-on-surface">{WEEKDAY_LABELS[h.dayOfWeek - 1]}</span>
                        <Switch
                            checked={h.isOpen}
                            onCheckedChange={(isOpen) => set(h.dayOfWeek, { isOpen })}
                            label={h.isOpen ? "Otwarte" : "Zamknięte"}
                            aria-label={`${WEEKDAY_LABELS[h.dayOfWeek - 1]}: ${h.isOpen ? "otwarte" : "zamknięte"}`}
                            className="w-32"
                        />
                        <div className="flex items-center gap-2">
                            <input
                                type="time"
                                step={900}
                                value={minuteToHHMM(h.openMinute)}
                                disabled={!h.isOpen}
                                onChange={(e) => Number.isFinite(hhmmToMinute(e.target.value)) && set(h.dayOfWeek, { openMinute: hhmmToMinute(e.target.value) })}
                                aria-label={`${WEEKDAY_LABELS[h.dayOfWeek - 1]}: otwarcie`}
                                className={input}
                            />
                            <span className="text-xs text-on-surface-variant">–</span>
                            <input
                                type="time"
                                step={900}
                                value={minuteToHHMM(h.closeMinute)}
                                disabled={!h.isOpen}
                                onChange={(e) => Number.isFinite(hhmmToMinute(e.target.value)) && set(h.dayOfWeek, { closeMinute: hhmmToMinute(e.target.value) })}
                                aria-label={`${WEEKDAY_LABELS[h.dayOfWeek - 1]}: zamknięcie`}
                                className={input}
                            />
                        </div>
                    </li>
                ))}
            </ul>
        </Card>
    );
}
