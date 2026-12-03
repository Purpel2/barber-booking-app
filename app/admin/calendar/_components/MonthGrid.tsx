"use client";

import { useMemo } from "react";
import {
    format,
    startOfMonth,
    endOfMonth,
    startOfWeek,
    endOfWeek,
    eachDayOfInterval,
    isSameMonth,
    parseISO,
} from "date-fns";
import type { CalendarSalonData } from "./types";
import { getMinutesFromDate } from "@/lib/time-utils";
import { isoDayOfWeekFromKey } from "@/lib/settings/opening-hours-shared";
import { dayOccupancyPercent } from "@/lib/calendar/occupancy";
import { CalendarOff } from "lucide-react";
import { blocksForDay } from "./BlockOverlay";

interface MonthGridProps {
    data: CalendarSalonData;
    onSelectDay: (dateStr: string) => void;
}

const WEEKDAYS = ["Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Niedz"];

/**
 * Widok miesiąca jako wybór daty: liczba aktywnych wizyt i obłożenie dnia, bez kart wizyt.
 * Praca operacyjna odbywa się w widoku dnia i tygodnia.
 */
export function MonthGrid({ data, onSelectDay }: MonthGridProps) {
    const current = parseISO(data.selectedDate);
    const days = eachDayOfInterval({
        start: startOfWeek(startOfMonth(current), { weekStartsOn: 1 }),
        end: endOfWeek(endOfMonth(current), { weekStartsOn: 1 }),
    });
    const todayKey = format(new Date(), "yyyy-MM-dd");

    const statsByDay = useMemo(() => {
        const map = new Map<string, { count: number; minutes: number }>();
        for (const apt of data.appointments) {
            if (apt.status === "CANCELLED" || apt.status === "NO_SHOW") continue;
            const key = format(new Date(apt.startTime), "yyyy-MM-dd");
            const start = getMinutesFromDate(new Date(apt.startTime));
            const end = getMinutesFromDate(new Date(apt.endTime)) || 1440;
            const prev = map.get(key) ?? { count: 0, minutes: 0 };
            map.set(key, { count: prev.count + 1, minutes: prev.minutes + Math.max(0, end - start) });
        }
        return map;
    }, [data.appointments]);

    return (
        <div className="p-3 sm:p-4">
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2" role="grid" aria-label="Wybierz dzień">
                {WEEKDAYS.map((d) => (
                    <div key={d} role="columnheader" className="text-center text-xs font-bold uppercase tracking-wider text-on-surface-variant py-1">
                        {d}
                    </div>
                ))}
                {days.map((day) => {
                    const key = format(day, "yyyy-MM-dd");
                    const stats = statsByDay.get(key) ?? { count: 0, minutes: 0 };
                    const count = stats.count;
                    const occupancy = dayOccupancyPercent({
                        bookedMinutes: stats.minutes,
                        opening: data.openingHours?.find((h) => h.dayOfWeek === isoDayOfWeekFromKey(key)),
                        barberCount: data.barbers.length,
                    });
                    const inMonth = isSameMonth(day, current);
                    const isToday = key === todayKey;
                    const isSelected = key === data.selectedDate;
                    const blockCount = blocksForDay(data.blocks, key).length;
                    return (
                        <button
                            key={key}
                            type="button"
                            role="gridcell"
                            onClick={() => onSelectDay(key)}
                            aria-label={`${format(day, "d.MM.yyyy")}: ${count} wizyt${occupancy != null ? `, obłożenie ${occupancy}%` : ""}${blockCount > 0 ? `, blokady: ${blockCount}` : ""}. Otwórz dzień`}
                            aria-current={isToday ? "date" : undefined}
                            className={`min-h-14 sm:min-h-18 rounded-xl border p-2 flex flex-col items-start justify-between text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${isSelected
                                    ? "border-primary bg-primary/10"
                                    : "border-surface-container-high bg-surface-container-lowest/40 hover:border-primary/50"
                                } ${inMonth ? "" : "opacity-40"}`}
                        >
                            <span className="w-full flex items-center justify-between gap-1">
                                <span
                                    className={`text-xs font-bold tabular-nums px-1.5 rounded-md ${isToday ? "bg-primary text-on-primary" : "text-on-surface"
                                        }`}
                                >
                                    {format(day, "d")}
                                </span>
                                {blockCount > 0 && (
                                    <span className="inline-flex items-center gap-0.5 text-xs text-on-surface-variant tabular-nums" data-testid="month-block-count" aria-hidden>
                                        <CalendarOff className="w-3.5 h-3.5" />
                                        {blockCount > 1 ? blockCount : ""}
                                    </span>
                                )}
                            </span>
                            {count > 0 && (
                                <span className="w-full space-y-1">
                                    <span className="flex items-baseline justify-between gap-1 text-xs">
                                        <span className="font-semibold text-on-surface">
                                            {count} <span className="hidden sm:inline">{count === 1 ? "wizyta" : count < 5 ? "wizyty" : "wizyt"}</span>
                                        </span>
                                        {occupancy != null && <span className="hidden sm:inline tabular-nums text-on-surface-variant">{occupancy}%</span>}
                                    </span>
                                    {occupancy != null && (
                                        <span className="block h-1.5 w-full rounded-full bg-surface-container-high overflow-hidden" aria-hidden>
                                            <span
                                                className={`block h-full rounded-full ${occupancy >= 85 ? "bg-warning" : "bg-primary"}`}
                                                style={{ width: `${Math.max(4, occupancy)}%` }}
                                            />
                                        </span>
                                    )}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
