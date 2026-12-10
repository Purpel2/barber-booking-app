"use client";

import { useMemo } from "react";
import { format, eachDayOfInterval, startOfWeek, endOfWeek, isSameDay, parseISO } from "date-fns";
import { pl } from "date-fns/locale";
import { Clock } from "lucide-react";
import type { CalendarSalonData, CalendarAppointmentItem, ColorMode } from "./types";
import { SLOT_HEIGHT } from "./types";
import { AppointmentCard } from "./AppointmentCard";
import { OutOfAxisBand } from "./OutOfAxisBand";
import { BlockOverlay, blocksForDay } from "./BlockOverlay";
import { buildTimelineSlots, isMinuteInTimeline, isOutsideOpening, minuteToOffset, partitionByAxis, timeStringToMinute } from "@/lib/calendar/timeline";
import { layoutLanesWithCancelled } from "@/lib/calendar/lanes";
import { isoDayOfWeekFromKey } from "@/lib/settings/opening-hours-shared";
import { getMinutesFromDate } from "@/lib/time-utils";
import { useNowMinute } from "./useNowMinute";

interface WeekGridProps {
    data: CalendarSalonData;
    colorMode: ColorMode;
    onSelectAppointment: (apt: CalendarAppointmentItem) => void;
    onCellClick: (timeStr: string, dateStr: string, outOfHours: boolean) => void;
    onShowDay?: (dateStr: string) => void;
}

const MAX_LANES = 3;
const GRID_COLUMNS = "5.5rem repeat(7, minmax(8rem, 1fr))";

const startOf = (apt: CalendarAppointmentItem) => getMinutesFromDate(new Date(apt.startTime));
const endOf = (apt: CalendarAppointmentItem) => getMinutesFromDate(new Date(apt.endTime)) || 1440;

/** Siatka tygodnia: dni w kolumnach, wizyty jako bloki, kliknięcie w pustą komórkę tworzy wizytę. */
export function WeekGrid({ data, colorMode, onSelectAppointment, onCellClick, onShowDay }: WeekGridProps) {
    const currentTimeMinutes = useNowMinute();
    const slots = useMemo(() => buildTimelineSlots(data.timeline), [data.timeline]);

    const days = useMemo(() => {
        const currDateObj = parseISO(data.selectedDate);
        const weekDays = eachDayOfInterval({ start: startOfWeek(currDateObj, { weekStartsOn: 1 }), end: endOfWeek(currDateObj, { weekStartsOn: 1 }) });
        return weekDays.map((day) => {
            const dayStr = format(day, "yyyy-MM-dd");
            const dayAppointments = data.appointments.filter((apt) => isSameDay(new Date(apt.startTime), day));
            const parts = partitionByAxis(dayAppointments, startOf, data.timeline);
            const lanes = layoutLanesWithCancelled(parts.inside.map((a) => ({ id: a.id, startMinute: startOf(a), endMinute: endOf(a), cancelled: a.status === "CANCELLED" })), MAX_LANES);
            const opening = data.openingHours?.find((h) => h.dayOfWeek === isoDayOfWeekFromKey(dayStr));
            return { day, dayStr, parts, lanes, opening };
        });
    }, [data.appointments, data.timeline, data.openingHours, data.selectedDate]);

    return (
        <div className="custom-scrollbar overflow-auto overscroll-contain min-w-full max-h-[calc(100dvh-13rem)]" data-testid="calendar-scroll">
            <div className="min-w-4xl">
                <div className="grid border-b border-surface-container-high/60 bg-surface-container-high sticky top-0 z-40 shadow-sm" style={{ gridTemplateColumns: GRID_COLUMNS }}>
                    <div className="p-3 border-r border-surface-container-high/60 flex items-center justify-center">
                        <Clock className="w-4 h-4 text-primary" aria-hidden />
                    </div>
                    {days.map(({ day, dayStr }) => {
                        const isDayToday = isSameDay(day, new Date());
                        return (
                            <div key={dayStr} className={`p-2.5 text-center border-r border-surface-container-high/60 last:border-r-0 ${isDayToday ? "bg-primary/10" : ""}`}>
                                <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider block">{format(day, "EEEE", { locale: pl })}</span>
                                <span className={`text-xs sm:text-sm font-black tabular-nums inline-block px-2 py-0.5 rounded-lg mt-0.5 ${isDayToday ? "bg-primary text-on-primary shadow-xs" : "text-on-surface"}`}>
                                    {format(day, "d MMM", { locale: pl })}
                                </span>
                            </div>
                        );
                    })}
                </div>

                <OutOfAxisBand
                    position="before"
                    boundaryMinute={data.timeline.startMinute}
                    gridTemplateColumns={GRID_COLUMNS}
                    columns={days.map((d) => ({ key: d.dayStr, items: d.parts.before }))}
                    onSelect={onSelectAppointment}
                />

                <div className="grid relative" style={{ gridTemplateColumns: GRID_COLUMNS }}>
                    <div className="border-r border-surface-container-high/60 bg-surface-container-lowest/40">
                        {slots.map((timeStr) => {
                            const isFullHour = timeStr.endsWith(":00");
                            const isHalfHour = timeStr.endsWith(":30");
                            return (
                                <div
                                    key={timeStr}
                                    style={{ height: `${SLOT_HEIGHT}px` }}
                                    className={`border-b border-surface-container-high/30 flex items-center justify-center tabular-nums ${isFullHour ? "text-xs font-bold text-on-surface bg-surface-container-high/20" : isHalfHour ? "text-xs font-semibold text-on-surface-variant/80" : "text-xs text-on-surface-variant/40"
                                        }`}
                                >
                                    {isFullHour || isHalfHour ? timeStr : ""}
                                </div>
                            );
                        })}
                    </div>

                    {days.map(({ day, dayStr, parts, lanes, opening }) => {
                        const isDayToday = isSameDay(day, new Date());
                        const showNowLine = isDayToday && isMinuteInTimeline(currentTimeMinutes, data.timeline);
                        const nowLineTop = minuteToOffset(currentTimeMinutes, data.timeline, SLOT_HEIGHT);
                        return (
                            <div key={dayStr} className={`border-r border-surface-container-high/60 last:border-r-0 relative ${isDayToday ? "bg-primary/2" : "bg-surface-container-lowest/10"}`}>
                                {showNowLine && (
                                    <div style={{ top: `${nowLineTop}px` }} className="absolute left-0 right-0 z-30 pointer-events-none flex items-center">
                                        <span className="w-2 h-2 rounded-full bg-danger shadow-xs -ml-1" />
                                        <div className="h-0.5 bg-danger/90 w-full" />
                                    </div>
                                )}

                                {slots.map((timeStr) => {
                                    const outside = isOutsideOpening(timeStringToMinute(timeStr) ?? 0, opening);
                                    return (
                                        <div
                                            key={timeStr}
                                            style={{ height: `${SLOT_HEIGHT}px` }}
                                            onClick={() => onCellClick(timeStr, dayStr, outside)}
                                            title={outside ? `Poza godzinami salonu (${timeStr}): wizyta wymaga potwierdzenia` : undefined}
                                            className={`border-b border-surface-container-high/30 transition-colors cursor-pointer ${outside ? "bg-surface-container-highest/40 hover:bg-warning/10" : "hover:bg-primary/5"
                                                }`}
                                        />
                                    );
                                })}

                                <BlockOverlay blocks={blocksForDay(data.blocks, dayStr)} timeline={data.timeline} barbers={data.barbers} compactBarberBlocks />

                                {parts.inside.map((apt) => {
                                    const slot = lanes.slots.get(apt.id);
                                    if (slot?.hidden) return null;
                                    return (
                                        <AppointmentCard
                                            key={apt.id}
                                            apt={apt}
                                            colorMode={colorMode}
                                            onSelect={onSelectAppointment}
                                            options={{ showBarber: true }}
                                            barbers={data.barbers}
                                            timelineStart={data.timeline.startMinute}
                                            timelineEnd={data.timeline.endMinute}
                                            lane={slot ? { index: slot.lane, count: slot.laneCount } : undefined}
                                        />
                                    );
                                })}

                                {lanes.clusters
                                    .filter((c) => c.hiddenIds.length > 0)
                                    .map((c) => (
                                        <button
                                            key={`more-${c.startMinute}`}
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onShowDay?.(dayStr);
                                            }}
                                            style={{ top: `${minuteToOffset(c.startMinute, data.timeline, SLOT_HEIGHT)}px` }}
                                            className="absolute right-1 z-20 min-h-7 min-w-7 pointer-coarse:min-h-11 pointer-coarse:min-w-11 px-2 rounded-xl bg-primary text-on-primary text-xs font-bold shadow-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                            aria-label={`${c.hiddenIds.length} kolejne równoległe wizyty: otwórz widok dnia ${dayStr}`}
                                        >
                                            +{c.hiddenIds.length}
                                        </button>
                                    ))}
                            </div>
                        );
                    })}
                </div>

                <OutOfAxisBand
                    position="after"
                    boundaryMinute={data.timeline.endMinute}
                    gridTemplateColumns={GRID_COLUMNS}
                    columns={days.map((d) => ({ key: d.dayStr, items: d.parts.after }))}
                    onSelect={onSelectAppointment}
                />
            </div>
        </div>
    );
}
