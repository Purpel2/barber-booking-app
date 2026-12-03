"use client";

import { Play, Receipt, ShieldAlert } from "lucide-react";
import type { CalendarAppointmentItem } from "./types";
import { useNowTimestamp } from "./useNowMinute";

export type AppointmentQuickAction = "start" | "checkout" | "no_show";

interface AppointmentQuickActionsProps {
    apt: CalendarAppointmentItem;
    onAction: (apt: CalendarAppointmentItem, action: AppointmentQuickAction) => void;
    revealOnHover?: boolean;
}

/**
 * Akcje bezpośrednio na karcie wizyty: Start, Rozlicz (zawsze przez kasę), No-show.
 * "Rozlicz" jest jedyną drogą do zamknięcia wizyty (Bug #1).
 */
export function AppointmentQuickActions({ apt, onAction, revealOnHover = false }: AppointmentQuickActionsProps) {
    const now = useNowTimestamp();
    const startPassed = now > 0 && new Date(apt.startTime).getTime() <= now;
    const canStart = apt.status === "CONFIRMED";
    const canCheckout = apt.status === "CONFIRMED" || apt.status === "IN_PROGRESS";
    const canNoShow = apt.status === "CONFIRMED" && startPassed;

    if (!canStart && !canCheckout && !canNoShow) return null;

    const btn =
        "w-9 h-9 inline-flex items-center justify-center rounded-lg border shadow-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

    return (
        <div
            className={`absolute bottom-1.5 right-1.5 z-20 flex items-center gap-1 ${
                revealOnHover ? "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100" : ""
            } transition-opacity`}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
        >
            {canNoShow && (
                <button
                    type="button"
                    onClick={() => onAction(apt, "no_show")}
                    className={`${btn} bg-surface-container-highest border-danger/40 text-danger-fg hover:bg-danger/20`}
                    aria-label={`No-show: ${apt.user.fullName}`}
                    title="Nie stawił się (No-show)"
                >
                    <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                </button>
            )}
            {canStart && (
                <button
                    type="button"
                    onClick={() => onAction(apt, "start")}
                    className={`${btn} bg-surface-container-highest border-success-border text-success-fg hover:bg-success/20`}
                    aria-label={`Rozpocznij wizytę: ${apt.user.fullName}`}
                    title="Klient na fotelu — start"
                >
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                </button>
            )}
            {canCheckout && (
                <button
                    type="button"
                    onClick={() => onAction(apt, "checkout")}
                    className={`${btn} bg-primary border-primary text-on-primary hover:bg-primary-hover`}
                    aria-label={`Rozlicz wizytę: ${apt.user.fullName}`}
                    title="Rozlicz (kasa)"
                >
                    <Receipt className="w-4 h-4" aria-hidden="true" />
                </button>
            )}
        </div>
    );
}
