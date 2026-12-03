"use client";

import Link from "next/link";
import { CalendarDays, Clock } from "lucide-react";
import { Card } from "@/app/admin/_kit/ui";
import { Avatar } from "@/lib/ui/Avatar";
import type { AdminDashboardToday } from "../actions";
import type { BarberNowState, TodayBarberSlot, TodayBarberTimeline } from "@/lib/admin/today-board";

interface DashboardBarberTimelinesProps {
    today: AdminDashboardToday;
    canManageAppointments: boolean;
    onCheckout: (reservationId: string) => void;
}

const STATE_LABEL: Record<BarberNowState, string> = {
    BUSY: "Zajęty",
    FREE: "Wolny",
    BREAK: "Przerwa",
    OFF: "Dzień wolny",
    BEFORE_SHIFT: "Przed zmianą",
    AFTER_SHIFT: "Po zmianie",
};

const STATE_CLASS: Record<BarberNowState, string> = {
    BUSY: "bg-warning-bg text-warning-fg border-warning-border",
    FREE: "bg-success-bg text-success-fg border-success-border",
    BREAK: "bg-chart-2/15 text-chart-2 border-chart-2/40",
    OFF: "bg-surface-container-high text-on-surface-variant border-surface-container-high",
    BEFORE_SHIFT: "bg-surface-container-high text-on-surface-variant border-surface-container-high",
    AFTER_SHIFT: "bg-surface-container-high text-on-surface-variant border-surface-container-high",
};

function slotClass(slot: TodayBarberSlot): string {
    if (slot.needsCheckout) return "bg-warning/30 border-warning-border text-warning-fg ring-1 ring-warning/60";
    switch (slot.status) {
        case "COMPLETED":
            return "bg-success/25 border-success/60 text-success-fg";
        case "IN_PROGRESS":
            return "bg-primary/30 border-primary text-on-surface";
        case "PENDING_PAYMENT":
            return "bg-surface-container-highest border-surface-container-high text-on-surface-variant";
        default:
            return "bg-chart-2/20 border-chart-2/50 text-on-surface";
    }
}

function stateDetail(t: TodayBarberTimeline): string | null {
    if (t.nowState === "BUSY" && t.current) return `do ${t.current.endTime} · ${t.current.clientName}`;
    if (t.nowState === "FREE" && t.freeUntil) return `do ${t.freeUntil}`;
    if (t.nowState === "BEFORE_SHIFT" && t.workStartMinute != null) {
        return `start ${String(Math.floor(t.workStartMinute / 60)).padStart(2, "0")}:${String(t.workStartMinute % 60).padStart(2, "0")}`;
    }
    return null;
}

/**
 * Oś "Dziś" per barber (Barber = Fotel). Każdy blok wizyty jest klikalny:
 * wizyta po czasie bez rozliczenia → kasa (CheckoutModal), pozostałe → kalendarz.
 */
export function DashboardBarberTimelines({ today, canManageAppointments, onCheckout }: DashboardBarberTimelinesProps) {
    const { timeline, barbers, nowMinute } = today;
    const span = Math.max(60, timeline.endMinute - timeline.startMinute);
    const pct = (minute: number) => `${(Math.min(Math.max(minute, timeline.startMinute), timeline.endMinute) - timeline.startMinute) / span * 100}%`;
    const widthPct = (start: number, end: number) => {
        const s = Math.max(start, timeline.startMinute);
        const e = Math.min(end, timeline.endMinute);
        return `${(Math.max(0, e - s) / span) * 100}%`;
    };
    const nowVisible = nowMinute >= timeline.startMinute && nowMinute <= timeline.endMinute;

    const hourTicks: number[] = [];
    const tickStep = span > 600 ? 120 : 60;
    for (let m = timeline.startMinute; m <= timeline.endMinute; m += tickStep) hourTicks.push(m);

    const ordered = [...barbers].sort((a, b) => Number(b.isWorking) - Number(a.isWorking));

    return (
        <Card variant="default" padding="lg" className="flex flex-col gap-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-surface-container-high">
                        <Clock className="w-4 h-4 text-primary" aria-hidden />
                    </div>
                    <div>
                        <h2 className="text-xs font-headline font-bold uppercase tracking-wider text-on-surface">
                            Dzień barberów
                        </h2>
                        <p className="text-xs text-on-surface-variant">
                            Obłożenie {today.occupancyPercent}% · teraz {today.nowTime}
                        </p>
                    </div>
                </div>
                <Link
                    href="/admin/calendar"
                    className="min-h-11 inline-flex items-center gap-1.5 px-3 rounded-xl border border-surface-container-high bg-surface-container-high text-xs font-bold text-on-surface hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                    <CalendarDays className="w-4 h-4 text-primary" aria-hidden />
                    Kalendarz
                </Link>
            </div>

            {ordered.length === 0 ? (
                <p className="text-xs text-on-surface-variant py-6 text-center">Brak aktywnych barberów.</p>
            ) : (
                <div className="flex flex-col gap-3 min-w-0">
                    <div className="hidden md:grid md:grid-cols-[13rem_1fr] gap-3" aria-hidden>
                        <span />
                        <div className="relative h-4">
                            {hourTicks.map((m) => (
                                <span
                                    key={m}
                                    className="absolute -translate-x-1/2 text-xs tabular-nums text-on-surface-variant first:translate-x-0 last:-translate-x-full"
                                    style={{ left: pct(m) }}
                                >
                                    {String(Math.floor(m / 60)).padStart(2, "0")}
                                </span>
                            ))}
                        </div>
                    </div>

                    {ordered.map((t) => {
                        const detail = stateDetail(t);
                        return (
                            <div key={t.barberId} className="grid grid-cols-1 md:grid-cols-[13rem_1fr] gap-2 md:gap-3 items-center min-w-0">
                                <div className="flex items-center gap-3 min-w-0">
                                    <Avatar seed={t.barberId} src={t.imageUrl} name={t.name} size="sm" shape="rounded" />
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span className="text-xs font-bold text-on-surface truncate">{t.name}</span>
                                            <span className={`shrink-0 px-2 py-0.5 rounded-xl border text-xs font-bold ${STATE_CLASS[t.nowState]}`}>
                                                {STATE_LABEL[t.nowState]}
                                            </span>
                                        </div>
                                        <p className="text-xs text-on-surface-variant truncate">
                                            {detail ?? (t.isWorking ? `${t.utilizationPercent}% obłożenia` : "Nie pracuje dziś")}
                                            {t.next && t.nowState !== "OFF" ? ` · następny ${t.next.time} ${t.next.clientName}` : ""}
                                        </p>
                                    </div>
                                </div>

                                <div className="relative h-11 rounded-xl bg-surface-container-lowest border border-surface-container-high overflow-hidden min-w-0">
                                    {t.isWorking && t.workStartMinute != null && t.workEndMinute != null ? (
                                        <>
                                            <div
                                                className="absolute inset-y-0 left-0 bg-surface-container-high/70"
                                                style={{ width: widthPct(timeline.startMinute, t.workStartMinute) }}
                                                aria-hidden
                                            />
                                            <div
                                                className="absolute inset-y-0 bg-surface-container-high/70"
                                                style={{ left: pct(t.workEndMinute), right: 0 }}
                                                aria-hidden
                                            />
                                        </>
                                    ) : (
                                        <div className="absolute inset-0 bg-surface-container-high/70" aria-hidden />
                                    )}
                                    {t.breaks.map((b) => (
                                        <div
                                            key={`${b.startMinute}-${b.endMinute}`}
                                            className="absolute inset-y-0 bg-chart-2/10 border-x border-chart-2/30"
                                            style={{ left: pct(b.startMinute), width: widthPct(b.startMinute, b.endMinute) }}
                                            aria-hidden
                                        />
                                    ))}

                                    {t.slots.map((slot) => {
                                        const label = `${slot.startTime}–${slot.endTime} ${slot.clientName}, ${slot.serviceName}`;
                                        const style = { left: pct(slot.startMinute), width: widthPct(slot.startMinute, slot.endMinute) };
                                        const cls = `absolute inset-y-1 rounded-lg border px-1.5 text-left text-xs font-bold truncate transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${slotClass(slot)}`;
                                        return slot.needsCheckout && canManageAppointments ? (
                                            <button
                                                key={slot.id}
                                                type="button"
                                                onClick={() => onCheckout(slot.id)}
                                                className={`${cls} cursor-pointer hover:brightness-125`}
                                                style={style}
                                                aria-label={`Rozlicz: ${label}`}
                                                title={`Rozlicz: ${label}`}
                                            >
                                                {slot.clientName}
                                            </button>
                                        ) : (
                                            <Link
                                                key={slot.id}
                                                href="/admin/calendar"
                                                className={`${cls} flex items-center hover:brightness-125`}
                                                style={style}
                                                aria-label={label}
                                                title={label}
                                            >
                                                {slot.clientName}
                                            </Link>
                                        );
                                    })}

                                    {nowVisible && (
                                        <div
                                            className="absolute inset-y-0 w-0.5 bg-danger pointer-events-none"
                                            style={{ left: pct(nowMinute) }}
                                            aria-hidden
                                        />
                                    )}
                                </div>
                            </div>
                        );
                    })}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-on-surface-variant pt-1" aria-hidden>
                        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-chart-2/40" />Zaplanowana</span>
                        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-primary/50" />W trakcie</span>
                        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-warning/50" />Do rozliczenia</span>
                        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-success/40" />Rozliczona</span>
                        <span className="inline-flex items-center gap-1.5"><span className="w-0.5 h-3 bg-danger" />Teraz</span>
                    </div>
                </div>
            )}
        </Card>
    );
}
