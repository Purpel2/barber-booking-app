"use client";

import { useState, useTransition } from "react";
import { AlertTriangle, ArrowRightLeft, Bell, CalendarX2, CheckCircle2, Clock, Coffee, Palmtree } from "lucide-react";
import { Modal } from "@/app/admin/_kit/ui";
import { notify } from "@/lib/ui/notify";
import {
    notifyReservationClientAction,
    previewScheduleExceptionAction,
    reassignReservationAction,
    saveScheduleExceptionAction,
    type ExceptionCollisionItem,
} from "../exception-actions";
import type { ScheduleExceptionType } from "@/lib/staff/schedule-exceptions";
import { ReasonPicker } from "@/lib/ui/ReasonPicker";
import { EXCEPTION_REASONS, NO_REASON, reasonIncomplete, reasonText, type ReasonValue } from "@/lib/ui/reason";

interface ScheduleExceptionModalProps {
    barbers: { barberId: string; name: string; isActive: boolean }[];
    initialBarberId?: string;
    today: string;
    onClose: () => void;
    onSaved: () => void;
}

const TYPES: { id: ScheduleExceptionType; label: string; hint: string; icon: typeof Palmtree }[] = [
    { id: "ABSENCE", label: "Nieobecność", hint: "Urlop, L4, szkolenie — cały dzień", icon: Palmtree },
    { id: "HOURS", label: "Inne godziny", hint: "Inna zmiana w wybrane dni", icon: Clock },
    { id: "BREAK", label: "Przerwa", hint: "Blokada części dnia", icon: Coffee },
];

const toMinute = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
};

type RowState = { status: "idle" | "moved" | "notified"; detail?: string };

/**
 * "Wyjątek w grafiku": jeden modal dla nieobecności, innych godzin i przerwy.
 * Kolidujące wizyty pojawiają się w tym samym oknie z akcjami "Przenieś do…" i "Powiadom".
 */
export function ScheduleExceptionModal({ barbers, initialBarberId, today, onClose, onSaved }: ScheduleExceptionModalProps) {
    const activeBarbers = barbers.filter((b) => b.isActive);
    const [barberId, setBarberId] = useState(initialBarberId ?? activeBarbers[0]?.barberId ?? "");
    const [type, setType] = useState<ScheduleExceptionType>("ABSENCE");
    const [startDate, setStartDate] = useState(today);
    const [endDate, setEndDate] = useState(today);
    const [timeFrom, setTimeFrom] = useState("12:00");
    const [timeTo, setTimeTo] = useState("13:00");
    const [reason, setReason] = useState<ReasonValue>({ choice: NO_REASON, custom: "" });
    const [collisions, setCollisions] = useState<ExceptionCollisionItem[] | null>(null);
    const [salonClosedDays, setSalonClosedDays] = useState<string[]>([]);
    const [isSaved, setIsSaved] = useState(false);
    const [rowState, setRowState] = useState<Record<string, RowState>>({});
    const [targetByReservation, setTargetByReservation] = useState<Record<string, string>>({});
    const [isPending, startTransition] = useTransition();

    const input = () => ({
        barberId,
        type,
        startDate,
        endDate: endDate < startDate ? startDate : endDate,
        ...(type === "ABSENCE" ? {} : { startMinute: toMinute(timeFrom), endMinute: toMinute(timeTo) }),
        reason: reasonText(reason) ?? undefined,
    });

    const resetCheck = () => {
        setCollisions(null);
        setSalonClosedDays([]);
        setIsSaved(false);
    };

    const handlePreview = () => {
        startTransition(async () => {
            const res = await previewScheduleExceptionAction(input());
            if (res.error) {
                notify.error(res.error);
                return;
            }
            setCollisions(res.collisions ?? []);
            setSalonClosedDays(res.salonClosedDays ?? []);
        });
    };

    const handleSave = () => {
        startTransition(async () => {
            const res = await saveScheduleExceptionAction(input());
            if (res.error) {
                notify.error(res.error);
                return;
            }
            setIsSaved(true);
            setCollisions(res.collisions ?? []);
            setSalonClosedDays(res.salonClosedDays ?? []);
            notify.success(
                (res.collisions?.length ?? 0) > 0
                    ? `Wyjątek zapisany. Do obsłużenia: ${res.collisions!.length} wiz.`
                    : "Wyjątek zapisany — brak kolidujących wizyt."
            );
            onSaved();
        });
    };

    const handleMove = (c: ExceptionCollisionItem) => {
        const target = targetByReservation[c.reservationId] ?? c.candidates[0]?.barberId;
        if (!target) return;
        startTransition(async () => {
            const res = await reassignReservationAction(c.reservationId, target);
            if (res.error) {
                notify.error(res.error);
                return;
            }
            const name = c.candidates.find((x) => x.barberId === target)?.barberName ?? "innego barbera";
            setRowState((prev) => ({ ...prev, [c.reservationId]: { status: "moved", detail: name } }));
            notify.success(`Wizyta ${c.date} ${c.time} przeniesiona do: ${name}. Klient dostał powiadomienie.`);
        });
    };

    const handleNotify = (c: ExceptionCollisionItem) => {
        startTransition(async () => {
            const res = await notifyReservationClientAction(c.reservationId);
            if (res.error) {
                notify.error(res.error);
                return;
            }
            setRowState((prev) => ({
                ...prev,
                [c.reservationId]: { status: "notified", detail: res.channel === "EMAIL" ? "E-mail wysłany" : "Powiadomienie w aplikacji" },
            }));
        });
    };

    const field = "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary";
    const btn = "min-h-11 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary inline-flex items-center gap-1.5";

    return (
        <Modal guardUnsavedChanges
            isOpen
            onClose={onClose}
            title="Wyjątek w grafiku"
            icon={<CalendarX2 className="w-5 h-5 text-primary" />}
            size="lg"
            footer={
                <div className="flex flex-wrap items-center justify-end gap-2 w-full">
                    <button type="button" onClick={onClose} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface-variant hover:text-on-surface`}>
                        {isSaved ? "Zamknij" : "Anuluj"}
                    </button>
                    {!isSaved && (
                        <>
                            <button
                                type="button"
                                onClick={handlePreview}
                                disabled={isPending || !barberId || reasonIncomplete(reason)}
                                className={`${btn} bg-surface-container border border-surface-container-high text-on-surface`}
                            >
                                Sprawdź kolizje
                            </button>
                            <button
                                type="button"
                                onClick={handleSave}
                                disabled={isPending || !barberId || reasonIncomplete(reason)}
                                className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}
                            >
                                {isPending ? "Zapisywanie…" : "Zapisz wyjątek"}
                            </button>
                        </>
                    )}
                </div>
            }
        >
            <div className="space-y-4">
                <fieldset disabled={isSaved} className="space-y-4">
                    <div role="radiogroup" aria-label="Typ wyjątku" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {TYPES.map((t) => (
                            <button
                                key={t.id}
                                type="button"
                                role="radio"
                                aria-checked={type === t.id}
                                onClick={() => {
                                    setType(t.id);
                                    resetCheck();
                                }}
                                className={`min-h-11 p-3 rounded-xl border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                    type === t.id ? "border-primary bg-primary/10" : "border-surface-container-high bg-surface-input hover:border-primary/40"
                                }`}
                            >
                                <span className="flex items-center gap-1.5 text-xs font-bold text-on-surface">
                                    <t.icon className="w-4 h-4 text-primary" aria-hidden />
                                    {t.label}
                                </span>
                                <span className="block text-xs text-on-surface-variant mt-0.5">{t.hint}</span>
                            </button>
                        ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <label className="text-xs font-bold text-on-surface">
                            Pracownik
                            <select
                                value={barberId}
                                onChange={(e) => {
                                    setBarberId(e.target.value);
                                    resetCheck();
                                }}
                                className={`${field} mt-1`}
                            >
                                {activeBarbers.map((b) => (
                                    <option key={b.barberId} value={b.barberId}>
                                        {b.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="text-xs font-bold text-on-surface">
                            Od
                            <input
                                type="date"
                                min={today}
                                value={startDate}
                                onChange={(e) => {
                                    setStartDate(e.target.value);
                                    if (endDate < e.target.value) setEndDate(e.target.value);
                                    resetCheck();
                                }}
                                className={`${field} mt-1`}
                            />
                        </label>
                        <label className="text-xs font-bold text-on-surface">
                            Do (włącznie)
                            <input
                                type="date"
                                min={startDate}
                                value={endDate}
                                onChange={(e) => {
                                    setEndDate(e.target.value);
                                    resetCheck();
                                }}
                                className={`${field} mt-1`}
                            />
                        </label>
                    </div>

                    {type !== "ABSENCE" && (
                        <div className="grid grid-cols-2 gap-3">
                            <label className="text-xs font-bold text-on-surface">
                                {type === "HOURS" ? "Praca od" : "Przerwa od"}
                                <input type="time" step={900} value={timeFrom} onChange={(e) => { setTimeFrom(e.target.value); resetCheck(); }} className={`${field} mt-1 tabular-nums`} />
                            </label>
                            <label className="text-xs font-bold text-on-surface">
                                {type === "HOURS" ? "Praca do" : "Przerwa do"}
                                <input type="time" step={900} value={timeTo} onChange={(e) => { setTimeTo(e.target.value); resetCheck(); }} className={`${field} mt-1 tabular-nums`} />
                            </label>
                        </div>
                    )}

                    <ReasonPicker
                        id="exception"
                        label="Powód (opcjonalnie, widoczny dla zespołu)"
                        options={EXCEPTION_REASONS}
                        value={reason}
                        onChange={setReason}
                        optional
                    />
                </fieldset>

                {salonClosedDays.length > 0 && (
                    <p className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-bg p-3 text-xs text-warning-fg">
                        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
                        Salon jest wtedy zamknięty ({salonClosedDays.map((d) => d.split("-").reverse().slice(0, 2).join(".")).join(", ")}). Klienci mogą umówić się online tylko do tego barbera i tylko w godzinach wyjątku.
                    </p>
                )}

                {collisions && (
                    <section aria-live="polite" className="space-y-2">
                        {collisions.length === 0 ? (
                            <p className="flex items-center gap-2 rounded-xl border border-success-border bg-success-bg p-3 text-xs text-success-fg">
                                <CheckCircle2 className="w-4 h-4" aria-hidden />
                                Brak kolidujących wizyt.
                            </p>
                        ) : (
                            <>
                                <p className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-bg p-3 text-xs text-warning-fg">
                                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
                                    {collisions.length} wiz. koliduje z wyjątkiem{isSaved ? "" : " (zapis ich nie zmienia)"}. Przenieś do wolnego
                                    barbera albo powiadom klienta.
                                </p>
                                <ul className="space-y-2">
                                    {collisions.map((c) => {
                                        const state = rowState[c.reservationId];
                                        const done = state && state.status !== "idle";
                                        return (
                                            <li key={c.reservationId} className="rounded-xl border border-surface-container-high bg-surface-input p-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                                <div className="min-w-0 text-xs">
                                                    <div className="font-bold text-on-surface">
                                                        <span className="tabular-nums">{c.date} {c.time}–{c.endTime}</span> · {c.clientName}
                                                    </div>
                                                    <div className="text-on-surface-variant truncate">
                                                        {c.services}
                                                        {c.status === "IN_PROGRESS" ? " · w trakcie" : ""}
                                                    </div>
                                                    {done && <div className="text-success mt-0.5">{state.status === "moved" ? `Przeniesiona: ${state.detail}` : state.detail}</div>}
                                                </div>
                                                {!done && (
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        {c.candidates.length > 0 ? (
                                                            <>
                                                                <label className="sr-only" htmlFor={`target-${c.reservationId}`}>Przenieś do</label>
                                                                <select
                                                                    id={`target-${c.reservationId}`}
                                                                    value={targetByReservation[c.reservationId] ?? c.candidates[0].barberId}
                                                                    onChange={(e) => setTargetByReservation((prev) => ({ ...prev, [c.reservationId]: e.target.value }))}
                                                                    className="min-h-11 bg-surface-container border border-surface-container-high text-on-surface text-xs rounded-xl px-2"
                                                                >
                                                                    {c.candidates.map((x) => (
                                                                        <option key={x.barberId} value={x.barberId}>{x.barberName}</option>
                                                                    ))}
                                                                </select>
                                                                <button type="button" onClick={() => handleMove(c)} disabled={isPending} className={`${btn} bg-primary/15 border border-primary/40 text-primary hover:bg-primary/25`}>
                                                                    <ArrowRightLeft className="w-4 h-4" aria-hidden />
                                                                    Przenieś
                                                                </button>
                                                            </>
                                                        ) : (
                                                            <span className="text-xs text-on-surface-variant">Nikt wolny o tej godzinie</span>
                                                        )}
                                                        <button type="button" onClick={() => handleNotify(c)} disabled={isPending} className={`${btn} bg-surface-container border border-surface-container-high text-on-surface`}>
                                                            <Bell className="w-4 h-4 text-primary" aria-hidden />
                                                            Powiadom
                                                        </button>
                                                    </div>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ul>
                            </>
                        )}
                    </section>
                )}
            </div>
        </Modal>
    );
}
