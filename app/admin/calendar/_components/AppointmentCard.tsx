"use client";

import React from "react";
import { format } from "date-fns";
import { AlertTriangle, Scissors } from "lucide-react";
import { BARBER_TONES, STATUS_TONES, isUnsettled, statusToneKey } from "./appointment-tones";
import { useNowMs } from "./useNowMinute";
import { formatPLN } from "@/lib/format";
import { Avatar } from "@/lib/ui/Avatar";
import { getMinutesFromDate } from "@/lib/time-utils";
import type { CalendarAppointmentItem, ColorMode } from "./types";
import { SLOT_HEIGHT } from "./types";

interface AppointmentCardProps {
    apt: CalendarAppointmentItem;
    colorMode: ColorMode;
    onSelect: (apt: CalendarAppointmentItem) => void;
    options?: { showBarber?: boolean };
    barbers?: { id: string; name: string }[];
    timelineStart: number;
    timelineEnd?: number;
    lane?: { index: number; count: number };
}

/**
 * Blok wizyty w siatce kalendarza, wyłącznie informacyjny (akcje w AppointmentSheet po kliknięciu).
 * Treść zależy od długości wizyty: do 30 min jedna linia, 31–59 min dwie, od 60 min także usługi i kwota.
 * Status płatności to kropka z opisem dla czytników ekranu.
 */
export function AppointmentCard({ apt, colorMode, onSelect, options, barbers = [], timelineStart, timelineEnd = 1440, lane }: AppointmentCardProps) {
    const aptStart = new Date(apt.startTime);
    const aptEnd = new Date(apt.endTime);
    const startMin = getMinutesFromDate(aptStart);
    const endMin = getMinutesFromDate(aptEnd) || 1440;
    const durationMin = Math.max(15, endMin - startMin);
    const visibleEnd = Math.min(endMin, timelineEnd);

    const top = Math.max(0, ((startMin - timelineStart) / 15) * SLOT_HEIGHT);
    const height = Math.max(SLOT_HEIGHT - 6, ((Math.max(15, visibleEnd - startMin)) / 15) * SLOT_HEIGHT - 4);

    const isNoShow = apt.status === "NO_SHOW";
    const isCancelled = apt.status === "CANCELLED";
    const isCompleted = apt.status === "COMPLETED";
    const isPaid = apt.paymentStatus === "PAID";

    const tier: "one" | "two" | "full" = durationMin <= 30 ? "one" : durationMin < 60 ? "two" : "full";

    let tone = "bg-surface-container-high/90 border-surface-container-high text-on-surface";
    if (colorMode === "status") tone = STATUS_TONES[statusToneKey(apt)].tile;
    else if (colorMode === "barber") {
        const idx = barbers.findIndex((b) => b.id === apt.barber.id);
        tone = BARBER_TONES[Math.max(0, idx) % BARBER_TONES.length].tile;
    }
    const nowMs = useNowMs();
    const unsettled = isUnsettled(apt, nowMs);

    const laneCount = Math.max(1, lane?.count ?? 1);
    const laneIndex = Math.min(lane?.index ?? 0, laneCount - 1);
    const style: React.CSSProperties = {
        top: `${top}px`,
        height: `${height}px`,
        left: `calc(${(laneIndex / laneCount) * 100}% + 3px)`,
        width: `calc(${100 / laneCount}% - 6px)`,
    };

    const time = format(aptStart, "HH:mm");
    const range = `${time}–${format(aptEnd, "HH:mm")}`;
    const shortName = shortClientName(apt.user.fullName);
    const paymentLabel = isPaid ? "opłacona" : "do zapłaty";
    const ariaLabel = `${unsettled ? "Uwaga – nierozliczona. " : ""}${range}, ${apt.user.fullName}${apt.user.isVip ? " (VIP)" : ""}, ${apt.barber.name}, ${apt.services.map((s) => s.name).join(", ")}, płatność ${paymentLabel}`;

    const dot = (
        <span
            className={`w-2 h-2 rounded-full shrink-0 ${isPaid ? "bg-success" : isCancelled || isNoShow ? "bg-on-surface-variant/40" : "bg-warning"}`}
            aria-hidden
            title={isPaid ? "Opłacona" : "Do zapłaty"}
        />
    );
    const tags = (
        <>
            {unsettled && (
                <span className="inline-flex items-center text-danger-fg shrink-0" title="Uwaga – nierozliczona: wizyta minęła, a nie została zamknięta w kasie" data-testid="unsettled-mark">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden />
                </span>
            )}
            {apt.user.isVip && <span className="text-xs font-black text-primary shrink-0">VIP</span>}
            {apt.user.isGuest && <span className="text-xs font-bold text-info-fg shrink-0">Walk-in</span>}
        </>
    );

    return (
        <div
            draggable={!isCancelled && !isCompleted}
            onDragStart={(e) => {
                e.dataTransfer.setData("text/plain", JSON.stringify({ appointmentId: apt.id }));
                e.dataTransfer.effectAllowed = "move";
            }}
            onClick={(e) => {
                e.stopPropagation();
                onSelect(apt);
            }}
            onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(apt);
                }
            }}
            style={style}
            className={`absolute z-10 min-w-0 overflow-hidden rounded-xl border shadow-sm cursor-pointer select-none transition-shadow hover:z-20 hover:ring-2 hover:ring-primary/60 focus-visible:z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${tone}`}
            role="button"
            tabIndex={0}
            aria-label={ariaLabel}
        >
            {tier === "one" ? (
                <div className="flex items-center gap-1.5 h-full px-2 min-w-0">
                    <span className="tabular-nums font-bold text-xs text-primary shrink-0">{time}</span>
                    <Avatar seed={apt.user.id} src={apt.user.avatarUrl} name={apt.user.fullName} size="xs" alt="" />
                    <span className="font-semibold text-xs truncate min-w-0">{shortName}</span>
                    <span className="ml-auto flex items-center gap-1 shrink-0">{dot}</span>
                </div>
            ) : (
                <div className="flex flex-col h-full px-2 py-1.5 gap-0.5 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                        <span className="tabular-nums font-bold text-xs text-primary shrink-0">{range}</span>
                        {options?.showBarber && (
                            <span className="flex items-center gap-1 min-w-0 text-xs text-on-surface-variant">
                                <Avatar seed={apt.barber.id} src={apt.barber.imageUrl} name={apt.barber.name} size="xs" alt="" />
                                <span className="truncate">{apt.barber.name}</span>
                            </span>
                        )}
                        <span className="ml-auto flex items-center gap-1.5 shrink-0">
                            {tags}
                            {dot}
                        </span>
                    </div>
                    <span className="flex items-center gap-1.5 min-w-0">
                        <Avatar seed={apt.user.id} src={apt.user.avatarUrl} name={apt.user.fullName} size="xs" alt="" />
                        <span className="font-bold text-xs truncate min-w-0">{apt.user.fullName}</span>
                        {tier === "two" && (
                            <span className="ml-auto shrink-0 tabular-nums text-xs font-bold text-primary">{formatPLN(apt.totalPrice, { minimumFractionDigits: 0 })}</span>
                        )}
                    </span>
                    {tier === "full" && (
                        <>
                            <span className="flex items-center gap-1 min-w-0 text-xs text-on-surface-variant">
                                <Scissors className="w-3 h-3 text-primary shrink-0" aria-hidden />
                                <span className="truncate">{apt.services.map((s) => s.name).join(", ")}</span>
                            </span>
                            <span className="mt-auto tabular-nums text-xs font-bold text-primary truncate">
                                {formatPLN(apt.totalPrice, { minimumFractionDigits: 0 })}
                            </span>
                        </>
                    )}
                </div>
            )}
        </div>
    );
}

/** „Jan Kowalski” → „Jan K.” (karty 15–30 min). */
export function shortClientName(fullName: string): string {
    const parts = fullName.trim().split(/\s+/);
    if (parts.length < 2) return fullName.trim();
    return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}
