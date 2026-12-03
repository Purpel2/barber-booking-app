"use client";

import { useState, useEffect, useTransition, useMemo } from "react";
import { Avatar } from "@/lib/ui/Avatar";
import { Modal } from "@/lib/ui/Modal";
import { format } from "date-fns";
import { ReasonPicker } from "@/lib/ui/ReasonPicker";
import { RESCHEDULE_REASONS, reasonText, type ReasonValue } from "@/lib/ui/reason";
import {
    Scissors,
    ArrowRightLeft,
    Check,
    AlertTriangle,
    Coffee,
    Lock,
    Sparkles,
    Loader2,
    ChevronLeft,
    ChevronRight,
} from "lucide-react";
import { notify } from "@/lib/ui/notify";
import type { CalendarAppointmentItem } from "./actions";
import {
    getBarberDayAvailabilityAction,
    getRescheduleWeekAction,
    rescheduleAppointmentAction,
    type RescheduleAvailabilityResult,
    type RescheduleWeekDay,
    type SlotAvailabilityItem,
} from "./reschedule-actions";

export interface RescheduleModalProps {
    isOpen: boolean;
    appointment: CalendarAppointmentItem | null;
    barbers: {
        id: string;
        name: string;
        role: string;
        imageUrl?: string | null;
    }[];
    initialBarberId?: string;
    initialDateStr?: string;
    initialTimeStr?: string;
    onClose: () => void;
    onSuccess: () => void;
}

/**
 * Uniwersalny modal przełożenia wizyty (RescheduleModal) z interaktywną siatką godzin
 * i weryfikacją kolizji terminów/przerw/urlopów/blokad w czasie rzeczywistym.
 */
export function RescheduleModal({
    isOpen,
    appointment,
    barbers,
    initialBarberId,
    initialDateStr,
    initialTimeStr,
    onClose,
    onSuccess,
}: RescheduleModalProps) {
    const [selectedBarberId, setSelectedBarberId] = useState<string>(
        () => initialBarberId || appointment?.barber.id || barbers[0]?.id || ""
    );
    const [selectedDate, setSelectedDate] = useState<string>(
        () => initialDateStr || (appointment ? format(new Date(appointment.startTime), "yyyy-MM-dd") : "")
    );
    const [selectedTime, setSelectedTime] = useState<string>(
        () => initialTimeStr || (appointment ? format(new Date(appointment.startTime), "HH:mm") : "")
    );
    const [reason, setReason] = useState<ReasonValue>({ choice: RESCHEDULE_REASONS[0], custom: "" });

    const [loaded, setLoaded] = useState<{ key: string; data: RescheduleAvailabilityResult | null; error: string | null } | null>(null);
    const [week, setWeek] = useState<{ key: string; days: RescheduleWeekDay[] } | null>(null);
    const [submitError, setSubmitError] = useState<{ time: string; message: string } | null>(null);

    const [isPending, startTransition] = useTransition();

    const durationMinutes = useMemo(() => {
        if (!appointment) return 30;
        const start = new Date(appointment.startTime).getTime();
        const end = new Date(appointment.endTime).getTime();
        const diffMin = Math.round((end - start) / (1000 * 60));
        return diffMin > 0 ? diffMin : 30;
    }, [appointment]);

    const reqKey = `${selectedBarberId}|${selectedDate}|${durationMinutes}`;
    const weekStart = mondayOf(selectedDate);
    const weekKey = `${selectedBarberId}|${weekStart}|${durationMinutes}`;
    const appointmentId = appointment?.id;

    useEffect(() => {
        if (!isOpen || !selectedBarberId || !selectedDate || !appointmentId) return;
        let isCurrent = true;
        getBarberDayAvailabilityAction({ barberId: selectedBarberId, dateStr: selectedDate, reservationId: appointmentId, durationMinutes })
            .then((res) => isCurrent && setLoaded({ key: reqKey, data: res, error: res.error ?? null }))
            .catch((err) => {
                console.error("Błąd pobierania dostępności:", err);
                if (isCurrent) setLoaded({ key: reqKey, data: null, error: "Nie udało się pobrać siatki godzin dla wybranego dnia." });
            });
        return () => {
            isCurrent = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, reqKey, appointmentId]);

    useEffect(() => {
        if (!isOpen || !selectedBarberId || !weekStart || !appointmentId) return;
        let isCurrent = true;
        getRescheduleWeekAction({ barberId: selectedBarberId, weekStart, durationMinutes, reservationId: appointmentId })
            .then((days) => isCurrent && setWeek({ key: weekKey, days }))
            .catch(() => isCurrent && setWeek({ key: weekKey, days: [] }));
        return () => {
            isCurrent = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, weekKey, appointmentId]);

    const isLoadingAvailability = loaded?.key !== reqKey;
    const availability = isLoadingAvailability ? null : loaded?.data ?? null;
    const loadError = isLoadingAvailability ? null : loaded?.error ?? null;
    const weekDays = week?.key === weekKey ? week.days : null;

    if (!isOpen || !appointment) return null;

    const currentBarber = barbers.find((b) => b.id === selectedBarberId);
    const selectedSlot = availability?.slots.find((s) => s.time === selectedTime);
    const selectedSlotError =
        submitError && submitError.time === selectedTime
            ? submitError.message
            : !selectedTime || !availability || availability.closedReason
                ? availability?.closedReason && selectedTime
                    ? availability.closedReason
                    : null
                : !selectedSlot
                    ? "Wybrana godzina leży poza harmonogramem pracy."
                    : !selectedSlot.canFit
                        ? selectedSlot.conflictReason || "Wybrany termin koliduje z inną pozycją."
                        : null;

    const computedEndTimeStr = (() => {
        if (!selectedTime) return "";
        const [h, m] = selectedTime.split(":").map(Number);
        const totalMinutes = h * 60 + m + durationMinutes;
        const endH = Math.floor(totalMinutes / 60);
        const endM = totalMinutes % 60;
        return `${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}`;
    })();

    const handleSelectSlot = (slot: SlotAvailabilityItem) => {
        setSubmitError(null);
        setSelectedTime(slot.time);
    };

    const handleDateChange = (newDateVal: string) => {
        if (!newDateVal) return;
        setSubmitError(null);
        setSelectedDate(newDateVal);
    };

    const handleBarberChange = (newBarberVal: string) => {
        setSubmitError(null);
        setSelectedBarberId(newBarberVal);
    };

    const handleSubmit = () => {
        if (!selectedBarberId || !selectedDate || !selectedTime) {
            notify.error("Wybierz fryzjera, datę oraz godzinę z siatki!");
            return;
        }

        if (selectedSlot && !selectedSlot.canFit) {
            notify.error(selectedSlotError || "Wybrany termin jest niedostępny lub koliduje z inną wizytą.");
            return;
        }

        const effectiveReason = reasonText(reason);
        if (!effectiveReason) {
            notify.error("Wpisz powód przełożenia (pole „Inne”).");
            return;
        }

        startTransition(async () => {
            const res = await rescheduleAppointmentAction({
                reservationId: appointment.id,
                newBarberId: selectedBarberId,
                newDateStr: selectedDate,
                newTimeStr: selectedTime,
                reason: effectiveReason,
            });

            if (res.error) {
                notify.error(res.error);
                setSubmitError({ time: selectedTime, message: res.error });
            } else {
                notify.success("Wizyta została pomyślnie przeniesiona!");
                onSuccess();
                onClose();
            }
        });
    };

    const footerContent = (
        <div className="flex items-center justify-end gap-3 w-full">
            <button
                type="button"
                onClick={onClose}
                disabled={isPending}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
            >
                Anuluj
            </button>
            <button
                type="button"
                onClick={handleSubmit}
                disabled={isPending || !selectedTime || Boolean(selectedSlotError) || !reasonText(reason)}
                className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed text-on-primary text-xs font-bold uppercase tracking-wide shadow-lg shadow-primary/25 flex items-center gap-2 transition-colors cursor-pointer"
            >
                {isPending ? (
                    <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Przenoszenie...
                    </>
                ) : (
                    <>
                        <Check className="w-4 h-4" />
                        Zatwierdź i Przenieś
                    </>
                )}
            </button>
        </div>
    );

    return (
        <Modal guardUnsavedChanges
            isOpen={isOpen}
            onClose={onClose}
            title="Przełóż wizytę / Zmień fryzjera"
            subtitle="Wybierz nowy termin i barbera"
            icon={<ArrowRightLeft className="w-5 h-5 text-primary" />}
            size="xl"
            footer={footerContent}
            closeOnClickOutside={!isPending}
            closeOnEsc={!isPending}
            bodyClassName="p-4 sm:p-6 space-y-5"
        >

            <div className="bg-surface-container-high/40 border border-surface-container-high rounded-2xl p-4 mb-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                    <Avatar seed={appointment.user.id}
                        src={appointment.user.avatarUrl}
                        name={appointment.user.fullName}
                        size="lg"
                    />
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <span className="font-bold text-on-surface text-sm truncate">
                                {appointment.user.fullName}
                            </span>
                            {appointment.user.isVip && (
                                <span className="px-1.5 py-0.5 rounded-full bg-warning/20 text-warning-fg text-xs font-black uppercase tracking-wider flex items-center gap-1 border border-warning-border">
                                    <Sparkles className="w-2.5 h-2.5" /> VIP
                                </span>
                            )}
                        </div>
                        <div className="text-xs text-on-surface-variant tabular-nums">
                            {appointment.user.phone}
                        </div>
                    </div>
                </div>

                <div className="bg-surface-container-lowest/80 border border-surface-container-high/60 rounded-xl px-3 py-2 text-xs flex items-center gap-3">
                    <Scissors className="w-4 h-4 text-primary shrink-0" />
                    <div>
                        <div className="font-semibold text-on-surface truncate max-w-50">
                            {appointment.services.map((s) => s.name).join(", ")}
                        </div>
                        <div className="text-xs text-on-surface-variant tabular-nums">
                            Obecnie: {format(new Date(appointment.startTime), "dd.MM.yyyy, HH:mm")} •{" "}
                            <span className="text-primary font-bold">{durationMinutes} min</span>
                        </div>
                    </div>
                </div>
            </div>

            <div className="mb-4">
                <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider block mb-2">
                    1. Wybierz fryzjera:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {barbers.map((b) => {
                        const isSelected = b.id === selectedBarberId;
                        return (
                            <button
                                key={b.id}
                                type="button"
                                onClick={() => handleBarberChange(b.id)}
                                className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${isSelected
                                        ? "bg-primary/15 border-primary text-on-surface shadow-md shadow-primary/10"
                                        : "bg-surface-container-lowest border-surface-container-high hover:border-surface-container-highest text-on-surface-variant hover:text-on-surface"
                                    }`}
                            >
                                <Avatar seed={b.id}
                                    src={b.imageUrl}
                                    name={b.name}
                                    size="md"
                                />
                                <div className="min-w-0">
                                    <div className="text-xs font-bold truncate text-on-surface">
                                        {b.name}
                                    </div>
                                    <div className="text-xs text-on-surface-variant truncate">
                                        {b.role}
                                    </div>
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="mb-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">2. Wybierz nowy dzień:</span>
                    <div className="flex items-center gap-1">
                        <button type="button" onClick={() => handleDateChange(shiftDays(selectedDate, -7))} aria-label="Poprzedni tydzień" className="min-h-11 min-w-11 rounded-xl inline-flex items-center justify-center bg-surface-container-high text-on-surface hover:bg-surface-container-highest cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                            <ChevronLeft className="w-4 h-4" aria-hidden />
                        </button>
                        <span className="min-w-36 text-center text-xs font-bold text-on-surface tabular-nums" aria-live="polite">
                            {weekLabel(weekStart)}
                        </span>
                        <button type="button" onClick={() => handleDateChange(shiftDays(selectedDate, 7))} aria-label="Następny tydzień" className="min-h-11 min-w-11 rounded-xl inline-flex items-center justify-center bg-surface-container-high text-on-surface hover:bg-surface-container-highest cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                            <ChevronRight className="w-4 h-4" aria-hidden />
                        </button>
                        <label className="sr-only" htmlFor="reschedule-date">Dowolna data</label>
                        <input
                            id="reschedule-date"
                            type="date"
                            value={selectedDate}
                            onChange={(e) => handleDateChange(e.target.value)}
                            className="min-h-11 ml-1 bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl px-2 outline-none focus:border-primary tabular-nums"
                        />
                    </div>
                </div>
                <div role="radiogroup" aria-label="Dzień tygodnia" className="grid grid-cols-7 gap-1.5" data-testid="reschedule-week">
                    {Array.from({ length: 7 }, (_, i) => shiftDays(weekStart, i)).map((d) => {
                        const info = weekDays?.find((x) => x.date === d);
                        const on = d === selectedDate;
                        const closed = info ? !info.isWorking : false;
                        return (
                            <button
                                key={d}
                                type="button"
                                role="radio"
                                aria-checked={on}
                                onClick={() => handleDateChange(d)}
                                aria-label={`${dayName(d)}: ${!info ? "sprawdzam" : closed ? info.reason || "nieczynne" : `${info.freeSlots} wolnych godzin`}`}
                                data-closed={closed || undefined}
                                className={`min-h-14 rounded-xl border text-xs flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${on
                                        ? "bg-primary text-on-primary border-primary"
                                        : closed
                                            ? "bg-surface-container-high/40 border-transparent text-on-surface-variant/60"
                                            : "bg-surface-container-lowest border-surface-container-high text-on-surface hover:border-primary/50"
                                    }`}
                            >
                                <span className="font-bold">{dayShort(d)}</span>
                                <span className="tabular-nums font-black">{Number(d.slice(8))}</span>
                                <span className={`tabular-nums ${on ? "" : closed ? "" : "text-success-fg"}`}>{!info ? "…" : closed ? "wolne" : info.freeSlots}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="mb-5">
                <div className="flex items-center justify-between mb-2.5">
                    <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider flex items-center gap-2">
                        <span>3. Wybierz godzinę rozpoczęcia ({durationMinutes} min):</span>
                        {isLoadingAvailability && <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />}
                    </label>
                    <div className="hidden sm:flex items-center gap-3 text-xs text-on-surface-variant">
                        <span className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-full bg-success/80" /> Wolny
                        </span>
                        <span className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-full bg-warning/80" /> Przerwa
                        </span>
                        <span className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded-full bg-danger/80" /> Zajęty
                        </span>
                    </div>
                </div>

                {availability?.closedReason && (
                    <div role="status" data-testid="reschedule-closed" className="p-3 rounded-xl bg-warning-bg border border-warning-border text-warning-fg text-xs flex items-center gap-2 mb-3">
                        <Lock className="w-4 h-4 shrink-0" aria-hidden />
                        <span>
                            <strong>{availability.closedReason}</strong> Wybierz inny dzień w pasku tygodnia.
                        </span>
                    </div>
                )}
                {loadError && (
                    <div role="alert" className="p-3 rounded-xl bg-danger-bg border border-danger-border text-danger-fg text-xs mb-3">
                        {loadError}
                    </div>
                )}

                <div className="bg-surface-container-lowest border border-surface-container-high rounded-2xl p-3 max-h-56 overflow-y-auto">
                    {isLoadingAvailability ? (
                        <div className="py-8 flex flex-col items-center justify-center gap-2 text-on-surface-variant text-xs">
                            <Loader2 className="w-6 h-6 animate-spin text-primary" />
                            <span>Sprawdzanie dostępności i kolizji terminów...</span>
                        </div>
                    ) : availability && !availability.closedReason && availability.slots.length > 0 ? (
                        <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
                            {availability.slots.map((slot) => {
                                const isChosen = selectedTime === slot.time;
                                let badgeStyle =
                                    "bg-surface-container border-surface-container-high text-on-surface-variant hover:border-surface-container-highest";

                                if (slot.isCurrentReservation) {
                                    badgeStyle =
                                        "bg-chart-2/10 border-chart-2/40 text-chart-2 hover:bg-chart-2/20";
                                } else if (slot.status === "BREAK") {
                                    badgeStyle =
                                        "bg-warning-bg border-warning-border text-warning-fg cursor-not-allowed";
                                } else if (slot.status === "BLOCKED") {
                                    badgeStyle =
                                        "bg-chart-3/10 border-chart-3/30 text-chart-3 cursor-not-allowed";
                                } else if (slot.status === "OCCUPIED") {
                                    badgeStyle =
                                        "bg-danger-bg border-danger-border text-danger-fg cursor-not-allowed";
                                } else if (slot.status === "OUT_OF_HOURS" || slot.status === "DAY_OFF") {
                                    badgeStyle =
                                        "bg-surface-container-high/40 border-surface-container-high text-on-surface-variant/40 cursor-not-allowed";
                                } else if (slot.canFit) {
                                    badgeStyle =
                                        "bg-success-bg border-success-border text-success-fg hover:bg-success/20 hover:border-success cursor-pointer";
                                } else {
                                    badgeStyle =
                                        "bg-warning-bg border-warning-border text-warning-fg cursor-pointer hover:border-warning-border";
                                }

                                if (isChosen) {
                                    badgeStyle =
                                        "bg-primary text-background font-bold border-primary shadow-lg shadow-primary/30 ring-2 ring-primary/40";
                                }

                                return (
                                    <button
                                        key={slot.time}
                                        type="button"
                                        onClick={() => handleSelectSlot(slot)}
                                        title={
                                            slot.conflictReason ||
                                            (slot.status === "OCCUPIED"
                                                ? `Zajęte przez: ${slot.occupiedDetails?.clientName}`
                                                : undefined)
                                        }
                                        className={`min-h-11 py-2 px-1 text-center rounded-xl text-xs tabular-nums border transition-colors ${badgeStyle}`}
                                    >
                                        {slot.time}
                                        {slot.status === "BREAK" && (
                                            <Coffee className="w-2.5 h-2.5 mx-auto mt-0.5 opacity-60" />
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="py-6 text-center text-xs text-on-surface-variant">
                            Brak dostępnych godzin w tym dniu.
                        </div>
                    )}
                </div>

                {selectedSlotError && (
                    <div className="mt-2.5 p-2.5 rounded-xl bg-danger-bg border border-danger-border text-danger-fg text-xs flex items-center gap-2 animate-in fade-in duration-150">
                        <AlertTriangle className="w-4 h-4 text-danger-fg shrink-0" />
                        <span>{selectedSlotError}</span>
                    </div>
                )}
            </div>

            <div className="mb-5">
                <ReasonPicker id="reschedule" label="Powód przeniesienia wizyty" options={RESCHEDULE_REASONS} value={reason} onChange={setReason} visibleToClient />
            </div>

            {selectedTime && (
                <div className="bg-success-bg border border-success-border rounded-2xl p-3.5 mb-5 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2.5 text-success-fg">
                        <Check className="w-4 h-4 text-success-fg shrink-0" />
                        <div>
                            <span className="font-bold">Nowy termin:</span>{" "}
                            <span className="tabular-nums">{selectedDate}</span>,{" "}
                            <span className="tabular-nums font-bold">
                                {selectedTime} – {computedEndTimeStr}
                            </span>{" "}
                            ({durationMinutes} min)
                            <div className="text-xs text-success-fg">
                                Fryzjer: <strong>{currentBarber?.name || "Wybrany"}</strong>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </Modal>
    );
}

function shiftDays(date: string, n: number): string {
    const d = new Date(`${date}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
}

function mondayOf(date: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
    const js = new Date(`${date}T12:00:00Z`).getUTCDay();
    return shiftDays(date, -((js + 6) % 7));
}

const dayShortFmt = new Intl.DateTimeFormat("pl-PL", { weekday: "short", timeZone: "UTC" });
const dayNameFmt = new Intl.DateTimeFormat("pl-PL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const dayShort = (d: string) => dayShortFmt.format(new Date(`${d}T12:00:00Z`));
const dayName = (d: string) => dayNameFmt.format(new Date(`${d}T12:00:00Z`));
function weekLabel(monday: string): string {
    if (!monday) return "";
    const end = shiftDays(monday, 6);
    const f = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}`;
    return `${f(monday)} – ${f(end)}`;
}
