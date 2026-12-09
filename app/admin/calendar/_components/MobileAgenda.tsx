"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Clock, Receipt, ArrowRightLeft, Play } from "lucide-react";
import { Avatar } from "@/lib/ui/Avatar";
import { formatPLN } from "@/lib/format";
import type { CalendarSalonData, CalendarAppointmentItem, ColorMode } from "./types";
import { SLOT_HEIGHT } from "./types";
import { buildTimelineSlots } from "@/lib/calendar/timeline";
import { getMinutesFromDate } from "@/lib/time-utils";
import type { AppointmentQuickAction } from "./AppointmentQuickActions";

interface MobileAgendaProps {
    data: CalendarSalonData;
    colorMode?: ColorMode;
    onSelectAppointment: (apt: CalendarAppointmentItem) => void;
    onCellClick: (timeStr: string, barberId?: string) => void;
    onOpenCheckout: (appointmentId: string) => void;
    onOpenReschedule: (apt: CalendarAppointmentItem) => void;
    onQuickAction: (apt: CalendarAppointmentItem, action: AppointmentQuickAction) => void;
}

/** Widok dnia kalendarza na telefonie: lista wizyt barberów w kolejności godzin z szybkimi akcjami. */
export function MobileAgenda({
    data,
    onSelectAppointment,
    onCellClick,
    onOpenCheckout,
    onOpenReschedule,
    onQuickAction,
}: MobileAgendaProps) {
    const slots = useMemo(() => buildTimelineSlots(data.timeline), [data.timeline]);
    const [activeBarberId, setActiveBarberId] = useState<string>(
        data.barbers[0]?.id || ""
    );

    const activeBarber = data.barbers.find((b) => b.id === activeBarberId) || data.barbers[0];

    const appointments = data.appointments.filter(
        (apt) => apt.barber.id === activeBarber?.id
    );

    return (
        <div className="flex flex-col w-full bg-surface-container rounded-2xl overflow-hidden shadow-xl border border-surface-container-high md:hidden">
            <div className="flex items-center gap-2 p-3 bg-surface-container-high/60 border-b border-surface-container-high overflow-x-auto no-scrollbar">
                {data.barbers.map((barber) => {
                    const isActive = barber.id === activeBarber?.id;
                    const bAptCount = data.appointments.filter((a) => a.barber.id === barber.id).length;

                    return (
                        <button
                            key={barber.id}
                            type="button"
                            onClick={() => setActiveBarberId(barber.id)}
                            className={`min-h-11 flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${isActive
                                    ? "bg-primary text-on-primary shadow-md shadow-primary/20 scale-[1.02]"
                                    : "bg-surface-container-lowest text-on-surface hover:bg-surface-container-high border border-surface-container-high/60"
                                }`}
                        >
                            <Avatar seed={barber.id} src={barber.imageUrl} name={barber.name} size="xs" />
                            <div className="text-left leading-tight">
                                <div className="truncate max-w-26">{barber.name}</div>
                                <div className={`text-xs ${isActive ? "text-background/80" : "text-primary font-medium"}`}>
                                    {bAptCount} {bAptCount === 1 ? "wizyta" : "wizyt"}
                                </div>
                            </div>
                        </button>
                    );
                })}
            </div>

            <div className="grid relative" style={{ gridTemplateColumns: "4.5rem 1fr" }}>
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
                                        : isHalfHour
                                            ? "text-xs font-semibold text-on-surface-variant/80"
                                            : "text-xs text-on-surface-variant/40"
                                    }`}
                            >
                                {isFullHour || isHalfHour ? timeStr : ""}
                            </div>
                        );
                    })}
                </div>

                <div className="relative bg-surface-container-lowest/10">
                    {slots.map((timeStr) => (
                        <div
                            key={timeStr}
                            style={{ height: `${SLOT_HEIGHT}px` }}
                            onClick={() => onCellClick(timeStr, activeBarber?.id)}
                            className="border-b border-surface-container-high/30 hover:bg-primary/5 transition-colors cursor-pointer"
                        />
                    ))}

                    {appointments.map((apt) => {
                        const aptStart = new Date(apt.startTime);
                        const aptEnd = new Date(apt.endTime);
                        const startMin = getMinutesFromDate(aptStart);
                        const endMin = getMinutesFromDate(aptEnd) || 1440;
                        const durationMin = Math.max(15, endMin - startMin);

                        const top = Math.max(0, ((startMin - data.timeline.startMinute) / 15) * SLOT_HEIGHT);
                        const height = Math.max(40, (durationMin / 15) * SLOT_HEIGHT - 4);
                        const isPaid = apt.paymentStatus === "PAID";
                        const isCompleted = apt.status === "COMPLETED";

                        return (
                            <div
                                key={apt.id}
                                onClick={() => onSelectAppointment(apt)}
                                style={{
                                    top: `${top}px`,
                                    height: `${height}px`,
                                    left: "4px",
                                    right: "4px",
                                }}
                                className={`absolute z-10 rounded-xl p-2.5 flex flex-col justify-between cursor-pointer border shadow-md transition-colors ${isCompleted
                                        ? "bg-success-bg border-success/70 text-success-fg"
                                        : apt.status === "NO_SHOW"
                                            ? "bg-danger-bg border-danger text-danger-fg"
                                            : "bg-surface-container-high/95 border-surface-container-high text-on-surface"
                                    }`}
                            >
                                <div className="flex items-center justify-between gap-1">
                                    <div className="flex items-center gap-1.5 tabular-nums font-bold text-xs text-primary">
                                        <Clock className="w-3.5 h-3.5" />
                                        <span>
                                            {format(aptStart, "HH:mm")} – {format(aptEnd, "HH:mm")}
                                        </span>
                                    </div>

                                    <div className="flex items-center gap-1 tabular-nums font-bold text-xs text-primary">
                                        <span>{formatPLN(apt.totalPrice, { minimumFractionDigits: 0 })}</span>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 my-auto">
                                    <Avatar seed={apt.user.id} src={apt.user.avatarUrl} name={apt.user.fullName} size="xs" />
                                    <div className="min-w-0">
                                        <span className="font-bold text-xs text-on-surface truncate block">
                                            {apt.user.fullName}
                                        </span>
                                        <span className="text-xs text-on-surface-variant truncate block">
                                            {apt.services.map((s) => s.name).join(", ")}
                                        </span>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between pt-1 border-t border-surface-container-high/40 text-xs">
                                    <span className={isPaid ? "text-success-fg font-bold" : "text-warning-fg font-bold"}>
                                        {isPaid ? "Opłacone" : "Nierozliczone"}
                                    </span>

                                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                        {apt.status === "CONFIRMED" && (
                                            <button
                                                type="button"
                                                onClick={() => onQuickAction(apt, "start")}
                                                className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg bg-surface-container text-success-fg hover:bg-surface-container-highest transition-colors"
                                                aria-label={`Rozpocznij wizytę: ${apt.user.fullName}`}
                                            >
                                                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                                            </button>
                                        )}
                                        {(apt.status === "CONFIRMED" || apt.status === "IN_PROGRESS") && (
                                            <button
                                                type="button"
                                                onClick={() => onOpenCheckout(apt.id)}
                                                className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg bg-surface-container text-primary hover:bg-surface-container-highest transition-colors"
                                                aria-label={`Rozlicz wizytę: ${apt.user.fullName}`}
                                            >
                                                <Receipt className="w-4 h-4" aria-hidden="true" />
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => onOpenReschedule(apt)}
                                            className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg bg-surface-container text-on-surface-variant hover:text-on-surface transition-colors"
                                            aria-label={`Przełóż wizytę: ${apt.user.fullName}`}
                                        >
                                            <ArrowRightLeft className="w-4 h-4" aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
