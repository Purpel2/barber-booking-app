"use client";

import { Fragment } from "react";
import { Avatar } from "@/lib/ui/Avatar";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { EmptyState } from "@/app/admin/_kit/ui/EmptyState";
import { RESERVATION_STATUS_BADGE } from "@/lib/ui/status-tones";
import type { ChairDayAppointment } from "../actions";
import { minuteToHHMM } from "../../_lib/day-key";
import { FOCUS_RING, PANE, ROW } from "../../_lib/ui";

export type QueueFilter = "ALL" | "WAITING" | "IN_CHAIR" | "DONE";

const FILTERS: { id: QueueFilter; label: string; match: (s: ChairDayAppointment["status"]) => boolean }[] = [
    { id: "ALL", label: "Wszystkie", match: () => true },
    { id: "WAITING", label: "Czeka", match: (s) => s === "CONFIRMED" || s === "PENDING_PAYMENT" },
    { id: "IN_CHAIR", label: "W fotelu", match: (s) => s === "IN_PROGRESS" },
    { id: "DONE", label: "Gotowe", match: (s) => s === "COMPLETED" || s === "NO_SHOW" || s === "CANCELLED" },
];

/** Wizyty widoczne przy danym filtrze — ta sama lista dla kolejki i skrótów J/K. */
export function filterQueue(appointments: ChairDayAppointment[], filter: QueueFilter): ChairDayAppointment[] {
    const active = FILTERS.find((f) => f.id === filter) ?? FILTERS[0];
    return appointments.filter((a) => active.match(a.status));
}

interface ChairQueueProps {
    appointments: ChairDayAppointment[];
    selectedId: string | null;
    onSelect: (id: string) => void;
    filter: QueueFilter;
    onFilterChange: (f: QueueFilter) => void;
    nowMinute: number | null;
}

/** Kolejka dnia: filtr statusów, wiersze w kolejności godzin, linia „teraz”. */
export function ChairQueue({ appointments, selectedId, onSelect, filter, onFilterChange, nowMinute }: ChairQueueProps) {
    const visible = filterQueue(appointments, filter);
    const nowIndex = nowMinute == null ? -1 : visible.findIndex((a) => a.startMinute > nowMinute);

    return (
        <section aria-label="Kolejka klientów" className={`${PANE} overflow-hidden`}>
            <div className="p-2 border-b border-outline-variant/30">
                <div role="tablist" aria-label="Filtr statusu" className="grid grid-cols-4 gap-1">
                    {FILTERS.map((f) => {
                        const count = appointments.filter((a) => f.match(a.status)).length;
                        const on = f.id === filter;
                        return (
                            <button
                                key={f.id}
                                type="button"
                                role="tab"
                                aria-selected={on}
                                onClick={() => onFilterChange(f.id)}
                                className={`min-h-11 pointer-coarse:min-h-12 px-2 rounded-xl text-xs font-semibold transition-colors flex flex-col items-center justify-center leading-tight ${FOCUS_RING} ${
                                    on ? "bg-primary text-on-primary" : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                                }`}
                            >
                                <span className="truncate max-w-full">{f.label}</span>
                                <span className="tabular-nums opacity-80">{count}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {visible.length === 0 ? (
                <EmptyState compact title={appointments.length === 0 ? "Brak wizyt w tym dniu" : "Brak wizyt w tym filtrze"} className="py-10" />
            ) : (
                <ol className="divide-y divide-outline-variant/30">
                    {visible.map((a, i) => {
                        const badge = RESERVATION_STATUS_BADGE[a.status] ?? { tone: "neutral" as const, label: a.status };
                        const selected = a.id === selectedId;
                        const duration = a.endMinute - a.startMinute;
                        return (
                            <Fragment key={a.id}>
                                {i === nowIndex && <NowLine minute={nowMinute!} />}
                                <li>
                                    <button
                                        type="button"
                                        data-reservation-id={a.id}
                                        onClick={() => onSelect(a.id)}
                                        aria-current={selected ? "true" : undefined}
                                        className={`${ROW} w-full flex items-center gap-3 px-3 py-2 text-left transition-colors ${FOCUS_RING} ${
                                            selected ? "bg-primary/10 shadow-[inset_3px_0_0_var(--color-primary)]" : "hover:bg-surface-container"
                                        } ${a.status === "CANCELLED" || a.status === "NO_SHOW" ? "opacity-60" : ""}`}
                                    >
                                        <span className="w-14 shrink-0 text-right">
                                            <span className="block text-base font-semibold tabular-nums">{minuteToHHMM(a.startMinute)}</span>
                                            <span className="block text-xs text-on-surface-variant tabular-nums">{duration} min</span>
                                        </span>
                                        <Avatar seed={a.client.id} src={a.client.avatarUrl} name={a.client.fullName} size="md" />
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-sm font-semibold truncate">{a.client.fullName}</span>
                                            <span className="block text-xs text-on-surface-variant truncate">{a.services.map((s) => s.name).join(", ") || "—"}</span>
                                        </span>
                                        <StatusBadge tone={badge.tone} pulse={"pulse" in badge ? badge.pulse : false} className="shrink-0" title={badge.label}>
                                            <span className="md:max-lg:sr-only xl:sr-only">{badge.label}</span>
                                        </StatusBadge>
                                    </button>
                                </li>
                            </Fragment>
                        );
                    })}
                    {nowIndex === -1 && nowMinute != null && visible.length > 0 && <NowLine minute={nowMinute} />}
                </ol>
            )}
        </section>
    );
}

function NowLine({ minute }: { minute: number }) {
    return (
        <li aria-label={`Teraz ${minuteToHHMM(minute)}`} className="flex items-center gap-2 px-3 py-1">
            <span className="text-xs font-bold text-danger-fg tabular-nums">{minuteToHHMM(minute)}</span>
            <span aria-hidden className="h-px flex-1 bg-danger" />
        </li>
    );
}
