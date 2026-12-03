"use client";

import { useRef } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { Avatar } from "@/lib/ui/Avatar";
import { fieldClass } from "@/lib/ui/field-styles";
import type { ChairDay } from "../actions";
import type { LiveRefreshState } from "@/lib/ui/use-live-refresh";
import { addDaysKey, dayLabel } from "../../_lib/day-key";
import { FOCUS_RING, ICON_BTN } from "../../_lib/ui";

const syncTime = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" });

interface ChairContextBarProps {
    day: ChairDay;
    date: string;
    onDateChange: (dayKey: string) => void;
    selectedBarberId: string;
    onBarberChange: (barberId: string) => void;
    live: LiveRefreshState;
}

/**
 * Pasek kontekstu fotela: barber i stanowisko, nawigacja po dniach z „Dziś”, status „na żywo”
 * i (administrator / recepcja) przełącznik fotela. Przyklejony pod paskiem powłoki.
 */
export function ChairContextBar({ day, date, onDateChange, selectedBarberId, onBarberChange, live }: ChairContextBarProps) {
    const dateInputRef = useRef<HTMLInputElement>(null);
    const isToday = date === day.todayKey;
    const chair = day.barber.defaultChair;

    const openPicker = () => {
        const el = dateInputRef.current;
        if (!el) return;
        try {
            el.showPicker();
        } catch {
            el.focus();
        }
    };

    return (
        <div className="sticky top-0 z-30 bg-surface-container-lowest/95 backdrop-blur-md border-b border-surface-container-high/60">
            <div className="max-w-400 mx-auto px-3 md:px-6 py-2 flex items-center gap-2 md:gap-4">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                    <Avatar seed={day.barber.id} src={day.barber.imageUrl} name={day.barber.name} size="md" shape="rounded" />
                    <div className="min-w-0 hidden sm:block">
                        <p className="font-headline font-bold truncate">{day.barber.name}</p>
                        <p className="text-xs text-on-surface-variant truncate">{chair ? chair.name : day.barber.role}</p>
                    </div>
                    {day.isAdminView && day.availableBarbers.length > 0 && (
                        <label className="hidden lg:block">
                            <span className="sr-only">Fotel barbera</span>
                            <select value={selectedBarberId} onChange={(e) => onBarberChange(e.target.value)} className={fieldClass({ className: "w-auto" })}>
                                {day.availableBarbers.map((b) => (
                                    <option key={b.id} value={b.id}>
                                        {b.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                </div>

                <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Wybór dnia">
                    <button type="button" className={ICON_BTN} onClick={() => onDateChange(addDaysKey(date, -1))} aria-label="Poprzedni dzień">
                        <ChevronLeft className="w-5 h-5" aria-hidden />
                    </button>
                    <button
                        type="button"
                        onClick={() => onDateChange(day.todayKey)}
                        aria-pressed={isToday}
                        className={`min-h-11 pointer-coarse:min-h-14 px-4 rounded-xl text-sm font-semibold tabular-nums transition-colors ${FOCUS_RING} ${isToday ? "bg-primary text-on-primary" : "bg-surface-container-high text-on-surface hover:bg-surface-container-highest"
                            }`}
                    >
                        {isToday ? (
                            <>
                                Dziś<span className="hidden sm:inline"> · {dayLabel(date)}</span>
                            </>
                        ) : (
                            dayLabel(date)
                        )}
                    </button>
                    <button type="button" className={ICON_BTN} onClick={() => onDateChange(addDaysKey(date, 1))} aria-label="Następny dzień">
                        <ChevronRight className="w-5 h-5" aria-hidden />
                    </button>
                    <button type="button" className={`${ICON_BTN} hidden sm:inline-flex`} onClick={openPicker} aria-label="Wybierz datę z kalendarza">
                        <CalendarDays className="w-5 h-5" aria-hidden />
                    </button>
                    <input
                        ref={dateInputRef}
                        type="date"
                        value={date}
                        onChange={(e) => e.target.value && onDateChange(e.target.value)}
                        className="sr-only"
                        tabIndex={-1}
                        aria-hidden
                    />
                </div>

                <button
                    type="button"
                    onClick={() => void live.refresh()}
                    className={`shrink-0 inline-flex items-center justify-center gap-2 min-h-11 min-w-11 pointer-coarse:min-h-14 pointer-coarse:min-w-14 px-2 sm:px-3 rounded-xl text-xs font-semibold text-on-surface-variant hover:bg-surface-container ${FOCUS_RING}`}
                    aria-label={`${live.isStale ? "Dane mogą być nieaktualne" : "Na żywo"}, ostatnio ${syncTime.format(new Date(live.lastSyncedAt))}. Odśwież teraz`}
                >
                    {live.isSyncing ? (
                        <RefreshCw className="w-4 h-4 animate-spin text-primary" aria-hidden />
                    ) : (
                        <span aria-hidden className={`w-2 h-2 rounded-full ${live.isStale ? "bg-warning" : "bg-success"}`} />
                    )}
                    <span className="tabular-nums hidden sm:inline">
                        {live.isStale ? "Brak połączenia" : "Na żywo"} · {syncTime.format(new Date(live.lastSyncedAt))}
                    </span>
                </button>
            </div>
        </div>
    );
}
