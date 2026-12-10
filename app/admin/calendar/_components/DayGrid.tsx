"use client";

import { useMemo } from "react";
import { Clock, Coffee, Timer } from "lucide-react";
import { format } from "date-fns";
import { Avatar } from "@/lib/ui/Avatar";
import type { CalendarSalonData, CalendarAppointmentItem, ColorMode } from "./types";
import { SLOT_HEIGHT } from "./types";
import { AppointmentCard } from "./AppointmentCard";
import { OutOfAxisBand } from "./OutOfAxisBand";
import { BlockOverlay, blocksForDay } from "./BlockOverlay";
import { layoutLanesWithCancelled } from "@/lib/calendar/lanes";
import { isoDayOfWeekFromKey } from "@/lib/settings/opening-hours-shared";
import { getMinutesFromDate } from "@/lib/time-utils";
import { buildTimelineSlots, isMinuteInTimeline, isOutsideOpening, minuteToOffset, partitionByAxis, timeStringToMinute } from "@/lib/calendar/timeline";
import { useNowMinute } from "./useNowMinute";

interface DayGridProps {
    data: CalendarSalonData;
    selectedBarberId: string;
    colorMode: ColorMode;
    onSelectAppointment: (apt: CalendarAppointmentItem) => void;
    onCellClick: (timeStr: string, barberId: string, outOfHours: boolean) => void;
    onDropAppointment: (appointmentId: string, targetBarberId: string, timeStr: string) => void;
    onRunningLate?: (barberId: string) => void;
}

/**
 * Siatka dnia: kolumny barberów, oś co najmniej 07:00–20:00, cieniowanie poza godzinami salonu,
 * pasma wizyt poza osią i tory dla nakładających się rezerwacji. Akcje wyłącznie w AppointmentSheet.
 */
export function DayGrid({
    data,
    selectedBarberId,
    colorMode,
    onSelectAppointment,
    onCellClick,
    onDropAppointment,
    onRunningLate,
}: DayGridProps) {
    const nowMinute = useNowMinute();
    const slots = useMemo(() => buildTimelineSlots(data.timeline), [data.timeline]);

    const isToday = data.selectedDate === format(new Date(), "yyyy-MM-dd");
    const showNowLine = isToday && isMinuteInTimeline(nowMinute, data.timeline);
    const nowLineTop = minuteToOffset(nowMinute, data.timeline, SLOT_HEIGHT);

    const filteredBarbers =
        selectedBarberId === "all" ? data.barbers : data.barbers.filter((b) => b.id === selectedBarberId);
    const columnsCount = Math.max(1, filteredBarbers.length);
    const gridTemplateColumns = `5.5rem repeat(${columnsCount}, minmax(13rem, 1fr))`;
    const opening = data.openingHours?.find((h) => h.dayOfWeek === isoDayOfWeekFromKey(data.selectedDate));

    const columns = filteredBarbers.map((barber) => {
        const parts = partitionByAxis(
            data.appointments.filter((apt) => apt.barber.id === barber.id),
            (a) => getMinutesFromDate(new Date(a.startTime)),
            data.timeline
        );
        const lanes = layoutLanesWithCancelled(
            parts.inside.map((a) => ({ id: a.id, startMinute: getMinutesFromDate(new Date(a.startTime)), endMinute: getMinutesFromDate(new Date(a.endTime)) || 1440, cancelled: a.status === "CANCELLED" })),
            3
        );
        return { barber, parts, lanes };
    });

    return (
        <div className="custom-scrollbar overflow-auto overscroll-contain min-w-full max-h-[calc(100dvh-13rem)]" data-testid="calendar-scroll">
            <div className="min-w-3xl">
                <div
                    className="grid border-b border-surface-container-high/60 bg-surface-container-high sticky top-0 z-40 shadow-sm"
                    style={{ gridTemplateColumns }}
                >
                    <div className="p-3 border-r border-surface-container-high/60 flex items-center justify-center">
                        <Clock className="w-4 h-4 text-primary" aria-hidden="true" />
                    </div>

                    {filteredBarbers.map((barber) => (
                        <div
                            key={barber.id}
                            className="p-2.5 border-r border-surface-container-high/60 last:border-r-0 flex items-center justify-between gap-2 min-w-0"
                        >
                            <div className="flex items-center gap-2.5 min-w-0">
                                <Avatar seed={barber.id} src={barber.imageUrl} name={barber.name} size="md" />
                                <div className="min-w-0">
                                    <div className="text-xs font-bold text-on-surface truncate">{barber.name}</div>
                                    <div className="text-xs text-primary truncate font-medium">{barber.role}</div>
                                </div>
                            </div>
                            {isToday && onRunningLate && (
                                <button
                                    type="button"
                                    onClick={() => onRunningLate(barber.id)}
                                    className="shrink-0 min-h-9 px-2 rounded-lg text-xs font-bold inline-flex items-center gap-1 bg-surface-container-highest border border-surface-container-high text-on-surface-variant hover:text-primary hover:border-primary/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    aria-label={`Spóźnienie +15 min: ${barber.name}`}
                                    title="Przesuń dzisiejsze nierozpoczęte wizyty o 15 min i powiadom klientów"
                                >
                                    <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>+15</span>
                                </button>
                            )}
                        </div>
                    ))}
                </div>

                <OutOfAxisBand
                    position="before"
                    boundaryMinute={data.timeline.startMinute}
                    gridTemplateColumns={gridTemplateColumns}
                    columns={columns.map((c) => ({ key: c.barber.id, items: c.parts.before }))}
                    onSelect={onSelectAppointment}
                />

                <div className="grid relative" style={{ gridTemplateColumns }}>
                    {showNowLine && (
                        <div
                            style={{ top: `${nowLineTop}px` }}
                            className="absolute left-0 right-0 z-30 pointer-events-none flex items-center"
                        >
                            <span className="w-2.5 h-2.5 rounded-full bg-danger shadow-md -ml-1.5" />
                            <div className="h-0.5 bg-danger/90 w-full" />
                            <span className="bg-danger text-on-surface tabular-nums text-xs font-bold px-1.5 py-0.5 rounded-l-md ml-auto shrink-0">
                                {format(new Date(), "HH:mm")}
                            </span>
                        </div>
                    )}

                    <div className="border-r border-surface-container-high/60 bg-surface-container-lowest/40">
                        {slots.map((timeStr) => {
                            const isFullHour = timeStr.endsWith(":00");
                            const isHalfHour = timeStr.endsWith(":30");
                            return (
                                <div
                                    key={timeStr}
                                    style={{ height: `${SLOT_HEIGHT}px` }}
                                    className={`border-b border-surface-container-high/30 flex items-center justify-center tabular-nums ${isFullHour
                                            ? "text-xs font-bold text-on-surface bg-surface-container-high/20"
                                            : "text-xs font-semibold text-on-surface-variant/80"
                                        }`}
                                >
                                    {isFullHour || isHalfHour ? timeStr : ""}
                                </div>
                            );
                        })}
                    </div>

                    {columns.map(({ barber, parts, lanes }) => {
                        const breaks =
                            barber.breaks && barber.breaks.length > 0
                                ? barber.breaks
                                : barber.breakStartMinute != null && barber.breakEndMinute != null
                                    ? [{ startMinute: barber.breakStartMinute, endMinute: barber.breakEndMinute, name: "Przerwa" }]
                                    : [];

                        return (
                            <div
                                key={barber.id}
                                className="border-r border-surface-container-high/60 last:border-r-0 relative bg-surface-container-lowest/10"
                            >
                                {slots.map((timeStr) => {
                                    const outside = isOutsideOpening(timeStringToMinute(timeStr) ?? 0, opening);
                                    return (
                                        <div
                                            key={timeStr}
                                            style={{ height: `${SLOT_HEIGHT}px` }}
                                            onClick={() => onCellClick(timeStr, barber.id, outside)}
                                            onDragOver={(e) => {
                                                e.preventDefault();
                                                e.dataTransfer.dropEffect = "move";
                                            }}
                                            onDrop={(e) => {
                                                e.preventDefault();
                                                try {
                                                    const payload = JSON.parse(e.dataTransfer.getData("text/plain"));
                                                    if (payload.appointmentId) {
                                                        onDropAppointment(payload.appointmentId, barber.id, timeStr);
                                                    }
                                                } catch {
                                                }
                                            }}
                                            className={`border-b border-surface-container-high/30 transition-colors cursor-pointer ${outside ? "bg-surface-container-highest/40 hover:bg-warning/10" : "hover:bg-primary/5"
                                                }`}
                                            title={outside ? `Poza godzinami salonu: ${barber.name} (${timeStr}), wizyta wymaga potwierdzenia` : `Dodaj wizytę: ${barber.name} (${timeStr})`}
                                        />
                                    );
                                })}

                                <BlockOverlay blocks={blocksForDay(data.blocks, data.selectedDate, barber.id)} timeline={data.timeline} barbers={data.barbers} />

                                {breaks
                                    .filter((brk) => brk.endMinute > data.timeline.startMinute)
                                    .map((brk, idx) => (
                                        <div
                                            key={`${brk.startMinute}-${idx}`}
                                            style={{
                                                top: `${Math.max(0, minuteToOffset(brk.startMinute, data.timeline, SLOT_HEIGHT))}px`,
                                                height: `${((brk.endMinute - Math.max(brk.startMinute, data.timeline.startMinute)) / 15) * SLOT_HEIGHT}px`,
                                                left: "4px",
                                                right: "4px",
                                            }}
                                            className="absolute z-1 rounded-xl bg-surface-container-highest/60 border border-dashed border-surface-container-high flex items-center justify-center gap-1.5 text-on-surface-variant select-none pointer-events-none"
                                        >
                                            <Coffee className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                                            <span className="text-xs font-bold">{brk.name || "Przerwa"}</span>
                                        </div>
                                    ))}

                                {parts.inside.map((apt) => {
                                    const slot = lanes.slots.get(apt.id);
                                    if (slot?.hidden) return null;
                                    return (
                                        <AppointmentCard
                                            key={apt.id}
                                            apt={apt}
                                            colorMode={colorMode}
                                            onSelect={onSelectAppointment}
                                            barbers={data.barbers}
                                            timelineStart={data.timeline.startMinute}
                                            timelineEnd={data.timeline.endMinute}
                                            lane={slot ? { index: slot.lane, count: slot.laneCount } : undefined}
                                        />
                                    );
                                })}
                            </div>
                        );
                    })}
                </div>

                <OutOfAxisBand
                    position="after"
                    boundaryMinute={data.timeline.endMinute}
                    gridTemplateColumns={gridTemplateColumns}
                    columns={columns.map((c) => ({ key: c.barber.id, items: c.parts.after }))}
                    onSelect={onSelectAppointment}
                />
            </div>
        </div>
    );
}
