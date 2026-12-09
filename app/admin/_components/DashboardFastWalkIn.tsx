"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { AlertTriangle, Armchair, CalendarPlus, RefreshCw, Shuffle } from "lucide-react";
import { Card, Modal } from "@/app/admin/_kit/ui";
import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { Avatar } from "@/lib/ui/Avatar";
import { formatPLN } from "@/lib/format";
import { notify } from "@/lib/ui/notify";
import { extendedShiftEnd, pickAnyBarber, walkInBarberStatus, walkInFit } from "@/lib/admin/fast-walkin";
import { buildWalkInPrefillHref } from "@/lib/calendar/walkin-prefill";
import { addDaysToDayKey } from "@/lib/admin/warsaw-range";
import { useRouter } from "next/navigation";
import {
    getFastWalkInBoardAction,
    getFastWalkInWindowAction,
    startFastWalkInAction,
    type FastWalkInBarber,
    type FastWalkInBoard,
} from "@/app/admin/calendar/fast-walkin-actions";
import type { FreeWindow } from "@/lib/admin/fast-walkin";
import { WalkInModal } from "@/app/admin/calendar/_components/WalkInModal";

const REFRESH_MS = 60_000;
const WINDOWS_SHOWN = 3;
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const field = "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-sm rounded-xl px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary";

/**
 * „Wolni teraz”: kafel barbera z aktualnym wolnym oknem i listą wolnych okien dnia (godziny i minuty).
 * Dotknięcie kafla albo okna pokazuje usługi mieszczące się w tym oknie; „Na fotel” zapisuje i rozpoczyna wizytę,
 * a w późniejszym oknie zapisuje ją na jego początek.
 */
export function DashboardFastWalkIn({ refreshToken, onWalkInCreated }: { refreshToken: number; onWalkInCreated: () => void }) {
    const [board, setBoard] = useState<FastWalkInBoard | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [target, setTarget] = useState<FastWalkInBarber | null>(null);
    const [picked, setPicked] = useState<string[]>([]);
    const router = useRouter();
    const [name, setName] = useState("");
    const [phone, setPhone] = useState("");
    const [planOpen, setPlanOpen] = useState(false);
    const [overtimeAck, setOvertimeAck] = useState<string | null>(null);
    const [isLoading, startLoading] = useTransition();
    const [isSaving, startSaving] = useTransition();
    const [isOpening, startOpening] = useTransition();
    const [expanded, setExpanded] = useState<string | null>(null);

    const load = useCallback(() => {
        startLoading(async () => {
            try {
                setBoard(await getFastWalkInBoardAction());
                setError(null);
            } catch {
                setError("Nie udało się sprawdzić dostępności.");
            }
        });
    }, []);

    useEffect(() => {
        load();
        const timer = window.setInterval(() => {
            if (document.visibilityState === "visible") load();
        }, REFRESH_MS);
        return () => window.clearInterval(timer);
    }, [load, refreshToken]);

    const open = (b: FastWalkInBarber, w?: FreeWindow) => {
        const show = (row: FastWalkInBarber) => {
            setTarget(row);
            setPicked([]);
            setOvertimeAck(null);
            setName("");
            setPhone("");
        };
        if (!w || w.isNow || w.startMinute === b.window?.startMinute) return show(b);
        startOpening(async () => {
            const row = await getFastWalkInWindowAction(b.barberId, w.startMinute);
            if ("error" in row) {
                notify.error(row.error);
                load();
                return;
            }
            show(row);
        });
    };

    const used = target ? target.services.filter((s) => picked.includes(s.id)).reduce((acc, s) => acc + s.blockMinutes, 0) : 0;
    const gap = target?.window?.gapMinutes ?? 0;
    const fitFor = (minutes: number) =>
        target?.window ? walkInFit({ startMinute: target.startMinute, blockMinutes: minutes, window: target.window, limits: target.limits }) : null;
    const selection = picked.length > 0 ? fitFor(used) : null;
    const pickKey = [...picked].sort().join(",");
    const needsAck = selection?.status === "OVERTIME";
    const acked = needsAck && overtimeAck === pickKey;
    const usable = (b: FastWalkInBarber) => b.services.filter((s) => s.fit !== "BLOCKED").length;

    const save = () => {
        if (!target) return;
        startSaving(async () => {
            const res = await startFastWalkInAction({
                barberId: target.barberId,
                serviceIds: picked,
                name,
                phone,
                confirmOvertime: acked,
                windowStartMinute: target.window && !target.window.isNow ? target.window.startMinute : undefined,
            });
            if (res.code === "OVERTIME") {
                setOvertimeAck(null);
                notify.error(res.error ?? "Wizyta przekracza czas pracy – potwierdź nadgodziny.");
                load();
                return;
            }
            if (!res.success) {
                notify.error(res.error ?? "Nie udało się zapisać walk-ina.");
                load();
                return;
            }
            if (res.error) notify.error(res.error);
            else notify.success(res.started ? `${target.name}: klient na fotelu (${res.time}).` : `${target.name}: walk-in zapisany na ${res.time}.`);
            setTarget(null);
            onWalkInCreated();
            load();
        });
    };

    const any = board ? pickAnyBarber(board.barbers) : null;

    const bookAnotherDay = () => {
        if (!target || !board) return;
        const tomorrow = addDaysToDayKey(board?.todayKey ?? "", 1);
        router.push(buildWalkInPrefillHref({ date: tomorrow, guestName: name, guestPhone: phone, serviceIds: picked }));
    };

    return (
        <Card variant="default" padding="lg" className="flex flex-col gap-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 className="text-sm font-bold text-on-surface">Wolni teraz</h2>
                    <p className="text-xs text-on-surface-variant">{board ? `Stan na ${board.nowTime}` : "Sprawdzanie…"}</p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={load}
                        disabled={isLoading}
                        aria-label="Odśwież dostępność"
                        className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-surface-container-high text-on-surface hover:bg-surface-container-high disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} aria-hidden />
                    </button>
                </div>
            </div>

            {error && <p className="text-xs text-danger-fg">{error}</p>}

            <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2">
                {board?.barbers.map((b) => {
                    const { label, tone, disabled } = walkInBarberStatus({ window: b.window, freeUntil: b.freeUntil, reason: b.reason, servicesCount: usable(b), overtimeOnly: b.overtimeOnly, shiftEnd: b.shiftEnd });
                    return (
                        <li key={b.barberId} className="rounded-xl border border-surface-container-high bg-surface-input">
                            <button
                                type="button"
                                onClick={() => open(b)}
                                disabled={disabled}
                                className="w-full min-h-14 flex items-center gap-3 rounded-xl px-3 py-2 text-left cursor-pointer hover:bg-surface-container-high/50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                aria-label={`${b.name}: ${label}${disabled ? "" : ". Dodaj walk-in"}`}
                            >
                                <Avatar seed={b.barberId} src={b.imageUrl} name={b.name} size="sm" />
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-semibold text-on-surface truncate">{b.name}</span>
                                    <StatusBadge tone={tone} wrap className="mt-0.5">{label}</StatusBadge>
                                </span>
                                {!disabled && <Armchair className="w-5 h-5 text-primary shrink-0" aria-hidden />}
                            </button>
                            {!b.overtimeOnly && b.windows.length > 0 && (
                                <div className="px-3 pb-3 flex flex-wrap gap-1.5" aria-label={`Wolne okna: ${b.name}`}>
                                    {(expanded === b.barberId ? b.windows : b.windows.slice(0, WINDOWS_SHOWN)).map((w) => (
                                        <button
                                            key={w.startMinute}
                                            type="button"
                                            onClick={() => open(b, w)}
                                            disabled={isOpening}
                                            className="min-h-11 px-3 rounded-xl border border-surface-container-high bg-surface-container text-xs font-semibold text-on-surface tabular-nums cursor-pointer hover:border-primary hover:text-primary transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                            aria-label={`${b.name}: wolne ${hm(w.startMinute)}–${hm(w.startMinute + w.gapMinutes)}, ${w.gapMinutes} min. Dodaj walk-in`}
                                        >
                                            {w.isNow ? "Teraz" : hm(w.startMinute)}–{hm(w.startMinute + w.gapMinutes)}
                                            <span className="text-on-surface-variant font-medium"> · {w.gapMinutes} min</span>
                                        </button>
                                    ))}
                                    {b.windows.length > WINDOWS_SHOWN && (
                                        <button
                                            type="button"
                                            onClick={() => setExpanded((cur) => (cur === b.barberId ? null : b.barberId))}
                                            aria-expanded={expanded === b.barberId}
                                            className="min-h-11 px-3 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        >
                                            {expanded === b.barberId ? "Mniej" : `+${b.windows.length - WINDOWS_SHOWN} więcej`}
                                        </button>
                                    )}
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>

            <div className="flex flex-wrap gap-2">
                <button
                    type="button"
                    onClick={() => any && open(any)}
                    disabled={!any || usable(any) === 0}
                    className="min-h-11 flex-1 px-3 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
                >
                    <Shuffle className="w-4 h-4" aria-hidden /> Ktokolwiek
                </button>
                <button
                    type="button"
                    onClick={() => setPlanOpen(true)}
                    className="min-h-11 flex-1 px-3 rounded-xl border border-surface-container-high text-on-surface text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                    <CalendarPlus className="w-4 h-4 text-primary" aria-hidden /> Walk-in na później
                </button>
            </div>

            {target && (
                <Modal
                    isOpen
                    onClose={() => !isSaving && setTarget(null)}
                    size="md"
                    title={`Walk-in: ${target.name}`}
                    subtitle={
                        target.overtimeOnly && target.window
                            ? `Nadgodziny ${target.window.isNow ? "od teraz" : `od ${hm(target.window.startMinute)}`} · zmiana ${target.window.gapMinutes > 0 ? `kończy się o ${target.shiftEnd}` : `zakończona o ${target.shiftEnd}`}`
                            : target.window?.isNow
                              ? `Wolny teraz · do ${target.freeUntil}`
                              : target.window
                                ? `Od ${hm(target.window.startMinute)} · do ${target.freeUntil}`
                                : ""
                    }
                    footer={
                        <div className="flex justify-end gap-2 w-full">
                            <button type="button" onClick={() => setTarget(null)} disabled={isSaving} className="min-h-11 px-4 rounded-xl text-xs font-bold border border-surface-container-high text-on-surface cursor-pointer">
                                Anuluj
                            </button>
                            <button
                                type="button"
                                onClick={bookAnotherDay}
                                disabled={isSaving}
                                className="min-h-11 px-4 rounded-xl text-xs font-bold border border-surface-container-high text-on-surface cursor-pointer hover:bg-surface-container-high inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                <CalendarPlus className="w-4 h-4 text-primary" aria-hidden /> Inny dzień
                            </button>
                            <button
                                type="button"
                                onClick={save}
                                disabled={isSaving || picked.length === 0 || selection?.status === "BLOCKED" || (needsAck && !acked)}
                                className="min-h-11 px-4 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5 transition-colors"
                            >
                                <Armchair className="w-4 h-4" aria-hidden />
                                {isSaving ? "Zapisywanie…" : target.window?.isNow ? "Na fotel" : `Zapisz na ${target.window ? hm(target.window.startMinute) : ""}`}
                            </button>
                        </div>
                    }
                >
                    <div className="space-y-4">
                        <fieldset>
                            <legend className="text-xs font-bold text-on-surface mb-2">
                                Usługi <span className="tabular-nums text-on-surface-variant">({used}/{gap} min w oknie{target.shiftEnd ? ` · zmiana do ${target.shiftEnd}` : ""})</span>
                            </legend>
                            <p className="text-xs text-on-surface-variant mb-2">Zaznacz jedną usługę albo kilka (np. strzyżenie i broda).</p>
                            <div className="space-y-1.5 max-h-72 overflow-y-auto">
                                {target.services.map((s) => {
                                    const on = picked.includes(s.id);
                                    const fit = fitFor(on ? used : used + s.blockMinutes);
                                    const blocked = !on && fit?.status === "BLOCKED";
                                    const overtime = fit?.status === "OVERTIME" ? fit.overtimeMinutes : 0;
                                    return (
                                        <Checkbox
                                            key={s.id}
                                            checked={on}
                                            disabled={blocked}
                                            onChange={(e) => setPicked((prev) => (e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id)))}
                                            label={
                                                <span className="flex flex-col gap-0.5 w-full min-w-0">
                                                    <span className="flex items-center justify-between gap-3 w-full">
                                                        <span>{s.name}</span>
                                                        <span className="tabular-nums text-on-surface-variant whitespace-nowrap">
                                                            {s.blockMinutes} min · {formatPLN(s.price)}
                                                        </span>
                                                    </span>
                                                    {blocked && fit?.status === "BLOCKED" && <span className="text-xs text-on-surface-variant">{fit.reason}</span>}
                                                    {!blocked && overtime > 0 && (
                                                        <span className="text-xs font-semibold text-danger-fg" data-testid="walkin-overtime-hint">
                                                            Przekracza czas pracy o {overtime} min
                                                        </span>
                                                    )}
                                                </span>
                                            }
                                            className={`w-full rounded-xl border px-3 text-sm ${!blocked && overtime > 0 ? "border-danger/60 bg-danger-bg/40" : "border-surface-container-high bg-surface-input"}`}
                                        />
                                    );
                                })}
                            </div>
                        </fieldset>
                        {needsAck && selection?.status === "OVERTIME" && (
                            <div role="alert" className="rounded-xl border border-danger bg-danger-bg p-3 space-y-2" data-testid="walkin-overtime-warning">
                                <p className="flex items-start gap-2 text-sm font-bold text-danger-fg">
                                    <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
                                    Usługa przekracza czas pracy {target.name} o {selection.overtimeMinutes} min
                                </p>
                                <p className="text-xs text-on-surface">
                                    Zmiana kończy się o {target.shiftEnd}. Po zapisie zostanie wydłużona do {hm(extendedShiftEnd(selection.endMinute, target.limits?.hardEndMinute ?? selection.endMinute))} (koniec wizyty) – wpis trafi do dziennika zdarzeń.
                                </p>
                                <Checkbox
                                    checked={acked}
                                    onChange={(e) => setOvertimeAck(e.target.checked ? pickKey : null)}
                                    label={<span className="font-semibold">Potwierdzam pracę po godzinach</span>}
                                    className="w-full rounded-xl border border-danger/60 bg-surface-input px-3 text-sm"
                                />
                            </div>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label className="text-xs font-bold text-on-surface space-y-1">
                                <span>Imię klienta (opcjonalnie)</span>
                                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={field} />
                            </label>
                            <label className="text-xs font-bold text-on-surface space-y-1">
                                <span>Telefon (opcjonalnie)</span>
                                <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" maxLength={20} className={field} />
                            </label>
                        </div>
                    </div>
                </Modal>
            )}

            {planOpen && (
                <WalkInModal
                    isOpen
                    onClose={() => setPlanOpen(false)}
                    onSuccess={() => {
                        setPlanOpen(false);
                        onWalkInCreated();
                        load();
                    }}
                />
            )}
        </Card>
    );
}
