"use client";

import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import React, { useState, useTransition } from "react";
import { Modal } from "@/app/admin/_kit/ui";
import { Ban, AlertTriangle } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import type { BlockScope } from "@prisma/client";
import { createTimeSlotBlockAction } from "../block-actions";
import { buildBlockDates, describeBlock, type BlockMode } from "@/lib/calendar/block-form";
import { ReasonPicker } from "@/lib/ui/ReasonPicker";
import { BLOCK_REASONS, NO_REASON, reasonIncomplete, reasonText, type ReasonValue } from "@/lib/ui/reason";
import { btnDanger } from "@/lib/ui/buttons";

const MODES: { id: BlockMode; label: string }[] = [
    { id: "ONCE", label: "Jednorazowo" },
    { id: "RANGE", label: "Zakres dni" },
    { id: "WEEKLY", label: "Co tydzień" },
];
const WEEKDAYS = ["Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Nd"];
const FIELD = "w-full min-h-11 bg-surface-container-lowest border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3.5 outline-none";

interface TimeSlotBlockModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess: () => void;
    currentDate: string;
    barbers: { id: string; name: string }[];
}

/** Okno dodawania blokady czasu (cały salon albo wybrani barberzy; jednorazowo, zakres dat lub co tydzień). */
export function TimeSlotBlockModal({
    isOpen,
    onClose,
    onSuccess,
    currentDate,
    barbers,
}: TimeSlotBlockModalProps) {
    const [title, setTitle] = useState("Przerwa techniczna / remont");
    const [scope, setScope] = useState<BlockScope>("SALON");
    const [selectedBarberId, setSelectedBarberId] = useState<string>(barbers[0]?.id || "");
    const [date, setDate] = useState(currentDate);
    const [mode, setMode] = useState<BlockMode>("ONCE");
    const [rangeTo, setRangeTo] = useState(currentDate);
    const [weekdays, setWeekdays] = useState<number[]>([]);
    const [weeklyUntil, setWeeklyUntil] = useState("");
    const [isAllDay, setIsAllDay] = useState(false);
    const [startHour, setStartHour] = useState("12:00");
    const [endHour, setEndHour] = useState("13:00");
    const [reason, setReason] = useState<ReasonValue>({ choice: NO_REASON, custom: "" });
    const [collisionWarning, setCollisionWarning] = useState<string | null>(null);

    const [isPending, startTransition] = useTransition();

    function timeToMinutes(t: string): number {
        const [h, m] = t.split(":").map(Number);
        return (h || 0) * 60 + (m || 0);
    }

    const handleSubmit = (e: React.FormEvent, forceIgnore = false) => {
        e.preventDefault();

        if (!title.trim()) {
            notify.error("Podaj tytuł blokady!");
            return;
        }

        const dates = buildBlockDates({
            mode,
            date,
            rangeFrom: date,
            rangeTo,
            weekdays,
            weeklyFrom: date,
            weeklyUntil,
            isAllDay,
            startMinute: timeToMinutes(startHour),
            endMinute: timeToMinutes(endHour),
        });
        if ("error" in dates) {
            notify.error(dates.error);
            return;
        }

        startTransition(async () => {
            const res = await createTimeSlotBlockAction(
                {
                    title: title.trim(),
                    scope,
                    barberIds: scope === "BARBER" ? [selectedBarberId] : [],
                    startDate: dates.startDate ?? null,
                    endDate: dates.endDate ?? null,
                    startMinute: dates.startMinute,
                    endMinute: dates.endMinute,
                    isAllDay: dates.isAllDay,
                    isRecurring: dates.isRecurring,
                    daysOfWeek: dates.daysOfWeek,
                    reason: reasonText(reason) ?? undefined,
                },
                { forceIgnoreCollisions: forceIgnore }
            );

            if (res.error) {
                notify.error(res.error);
            } else if (res.collisionError) {
                setCollisionWarning(res.message || "Wykryto kolizję z rezerwacjami.");
            } else {
                notify.success("Blokada terminu została pomyślnie utworzona!");
                setCollisionWarning(null);
                onSuccess();
                onClose();
            }
        });
    };

    return (
        <Modal guardUnsavedChanges
            isOpen={isOpen}
            onClose={onClose}
            title="Szybka Blokada Terminu / Stanowiska"
            description="Klienci nie zarezerwują tego czasu"
            icon={<Ban className="w-5 h-5 text-danger" />}
            size="md"
        >
            <form onSubmit={(e) => handleSubmit(e, false)} className="flex flex-col gap-4">
                {collisionWarning && (
                    <div className="p-3.5 rounded-xl bg-warning-bg border border-warning-border flex flex-col gap-2">
                        <div className="flex items-start gap-2.5">
                            <AlertTriangle className="w-4 h-4 text-warning-fg shrink-0 mt-0.5" />
                            <span className="text-xs text-warning-fg">{collisionWarning}</span>
                        </div>
                        <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => setCollisionWarning(null)}
                                className="min-h-11 px-3 py-1.5 rounded-lg text-xs font-semibold text-on-surface-variant hover:text-on-surface"
                            >
                                Zmień godziny
                            </button>
                            <button
                                type="button"
                                onClick={(e) => handleSubmit(e, true)}
                                className="min-h-11 px-3 py-1.5 rounded-lg text-xs font-bold bg-warning text-background hover:bg-warning cursor-pointer shadow-xs"
                            >
                                Zastosuj mimo kolizji
                            </button>
                        </div>
                    </div>
                )}

                <div>
                    <label className="text-xs font-bold text-on-surface block mb-1 uppercase tracking-wider">
                        Powód / Tytuł blokady *
                    </label>
                    <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="np. Szkolenie personelu, Awaria fotela, Remont"
                        required
                        className="w-full bg-surface-container-lowest border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3.5 py-2.5 outline-none font-medium transition-colors"
                    />
                </div>

                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <label className="text-xs font-bold text-on-surface block mb-1 uppercase tracking-wider">
                            Zakres blokady *
                        </label>
                        <select
                            value={scope}
                            onChange={(e) => setScope(e.target.value as BlockScope)}
                            className="w-full bg-surface-container-lowest border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3.5 py-2.5 outline-none cursor-pointer"
                        >
                            <option value="SALON">Cały Salon</option>
                            <option value="BARBER">Konkretny Fryzjer</option>
                        </select>
                    </div>

                    <div>
                        <label htmlFor="block-date" className="text-xs font-bold text-on-surface block mb-1 uppercase tracking-wider">
                            {mode === "ONCE" ? "Data blokady *" : "Od dnia *"}
                        </label>
                        <input id="block-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required className={FIELD} />
                    </div>
                </div>

                <div role="radiogroup" aria-label="Rodzaj blokady" className="grid grid-cols-3 gap-1 rounded-xl border border-surface-container-high bg-surface-container-lowest p-1">
                    {MODES.map((m) => (
                        <button
                            key={m.id}
                            type="button"
                            role="radio"
                            aria-checked={mode === m.id}
                            onClick={() => setMode(m.id)}
                            className={`min-h-11 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                mode === m.id ? "bg-primary text-on-primary" : "text-on-surface-variant hover:text-on-surface"
                            }`}
                        >
                            {m.label}
                        </button>
                    ))}
                </div>

                {mode === "RANGE" && (
                    <div>
                        <label htmlFor="block-range-to" className="text-xs font-bold text-on-surface block mb-1 uppercase tracking-wider">
                            Do dnia (włącznie) *
                        </label>
                        <input id="block-range-to" type="date" value={rangeTo} min={date} onChange={(e) => setRangeTo(e.target.value)} required className={FIELD} />
                    </div>
                )}

                {mode === "WEEKLY" && (
                    <div className="space-y-3">
                        <div role="group" aria-label="Dni tygodnia" className="grid grid-cols-7 gap-1">
                            {WEEKDAYS.map((label, i) => {
                                const d = i + 1;
                                const on = weekdays.includes(d);
                                return (
                                    <button
                                        key={d}
                                        type="button"
                                        aria-pressed={on}
                                        onClick={() => setWeekdays((prev) => (on ? prev.filter((x) => x !== d) : [...prev, d]))}
                                        className={`min-h-11 rounded-xl text-xs font-bold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                            on ? "bg-primary text-on-primary border-primary" : "bg-surface-container-lowest border-surface-container-high text-on-surface-variant"
                                        }`}
                                    >
                                        {label}
                                    </button>
                                );
                            })}
                        </div>
                        <div>
                            <label htmlFor="block-weekly-until" className="text-xs font-bold text-on-surface block mb-1 uppercase tracking-wider">
                                Do dnia (opcjonalnie)
                            </label>
                            <input id="block-weekly-until" type="date" value={weeklyUntil} min={date} onChange={(e) => setWeeklyUntil(e.target.value)} className={FIELD} />
                            <span className="text-xs text-on-surface-variant mt-1 block">Puste = co tydzień bez końca.</span>
                        </div>
                    </div>
                )}

                {scope === "BARBER" && (
                    <div>
                        <label className="text-xs font-bold text-on-surface block mb-1 uppercase tracking-wider">
                            Wybierz Fryzjera *
                        </label>
                        <select
                            value={selectedBarberId}
                            onChange={(e) => setSelectedBarberId(e.target.value)}
                            className="w-full bg-surface-container-lowest border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3.5 py-2.5 outline-none cursor-pointer"
                        >
                            {barbers.map((b) => (
                                <option key={b.id} value={b.id}>
                                    {b.name}
                                </option>
                            ))}
                        </select>
                    </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                    <Checkbox bare
                        id="isAllDayBlock"
                        checked={isAllDay}
                        onChange={(e) => setIsAllDay(e.target.checked)}
                    />
                    <label htmlFor="isAllDayBlock" className="text-xs text-on-surface font-semibold cursor-pointer">
                        Cały dzień
                    </label>
                </div>

                {!isAllDay && (
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs font-bold text-on-surface block mb-1 uppercase tracking-wider">
                                Od godziny
                            </label>
                            <input
                                type="time"
                                value={startHour}
                                onChange={(e) => setStartHour(e.target.value)}
                                className="w-full bg-surface-container-lowest border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3.5 py-2 outline-none tabular-nums"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-on-surface block mb-1 uppercase tracking-wider">
                                Do godziny
                            </label>
                            <input
                                type="time"
                                value={endHour}
                                onChange={(e) => setEndHour(e.target.value)}
                                className="w-full bg-surface-container-lowest border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3.5 py-2 outline-none tabular-nums"
                            />
                        </div>
                    </div>
                )}

                {(() => {
                    const preview = buildBlockDates({ mode, date, rangeFrom: date, rangeTo, weekdays, weeklyFrom: date, weeklyUntil, isAllDay, startMinute: timeToMinutes(startHour), endMinute: timeToMinutes(endHour) });
                    return "error" in preview ? null : (
                        <p className="text-xs text-on-surface-variant" aria-live="polite">
                            Blokada: <strong className="text-on-surface">{describeBlock(preview)}</strong>
                        </p>
                    );
                })()}

                <ReasonPicker
                    id="block"
                    label="Powód blokady (opcjonalnie, tylko dla zespołu)"
                    options={BLOCK_REASONS}
                    value={reason}
                    onChange={setReason}
                    optional
                />

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-surface-container-high/60 mt-1">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2.5 rounded-xl text-xs font-bold text-on-surface-variant hover:text-on-surface cursor-pointer"
                    >
                        Anuluj
                    </button>
                    <button
                        type="submit"
                        disabled={isPending || reasonIncomplete(reason)}
                        className={btnDanger()}
                    >
                        {isPending ? "Zapisywanie..." : "Utwórz Blokadę"}
                    </button>
                </div>
            </form>
        </Modal>
    );
}
