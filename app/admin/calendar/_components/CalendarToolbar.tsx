"use client";

import { format, parseISO } from "date-fns";
import { pl } from "date-fns/locale";
import {
    ChevronLeft,
    ChevronRight,
    User,
    Keyboard,
    Palette,
    Plus,
    Footprints,
    Banknote,
    ListOrdered,
    CalendarOff,
    Printer,
} from "lucide-react";
import Link from "next/link";
import { fieldClass } from "@/lib/ui/field-styles";
import type { CalendarView, ColorMode } from "./types";
import type { CalendarSearchHit } from "../actions";
import { CalendarSearch } from "./CalendarSearch";

interface CalendarToolbarProps {
    currentDate: string;
    selectedView: CalendarView;
    selectedBarberId: string;
    colorMode: ColorMode;
    barbers: { id: string; name: string; role?: string }[];
    onViewChange: (view: CalendarView) => void;
    onColorModeChange: (mode: ColorMode) => void;
    onBarberChange: (barberId: string) => void;
    onDateChange: (dateStr: string) => void;
    onPrev: () => void;
    onNext: () => void;
    onToday: () => void;
    onOpenShortcuts: () => void;
    onOpenNewModal: () => void;
    onOpenBlockModal: () => void;
    onOpenWalkIn: () => void;
    onOpenCashDrawer: () => void;
    onSearch: (query: string) => Promise<CalendarSearchHit[] | null>;
    onPickSearchHit: (hit: CalendarSearchHit) => void;
    onOpenWaitlist: () => void;
    waitlistCount: number;
}

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const SEG = "flex items-center gap-1 h-11 p-1 bg-surface-container-lowest rounded-xl border border-surface-container-high/60";
const SEG_BTN = `relative inline-flex items-center justify-center h-9 min-w-11 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer after:absolute after:inset-x-0 after:-inset-y-1 ${FOCUS}`;
const SEG_ON = "bg-primary text-on-primary";
const SEG_OFF = "text-on-surface-variant hover:text-on-surface hover:bg-surface-container";
const BTN = `inline-flex items-center justify-center gap-1.5 h-11 min-w-11 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${FOCUS}`;
const BTN_SECONDARY = `${BTN} bg-surface-container-lowest border-surface-container-high/60 text-on-surface hover:bg-surface-container-high`;
const BTN_ACCENT = `${BTN} bg-primary/15 border-primary/40 text-primary hover:bg-primary/25`;
const BTN_PRIMARY = `${BTN} px-4 bg-primary border-primary text-on-primary hover:bg-primary-hover active:scale-[0.98] shadow-md shadow-primary/20`;

const VIEWS: { id: CalendarView; label: string; hint: string }[] = [
    { id: "day", label: "Dzień", hint: "Widok dzienny (skrót: D)" },
    { id: "week", label: "Tydzień", hint: "Widok tygodniowy (skrót: W)" },
    { id: "month", label: "Miesiąc", hint: "Widok miesięczny (skrót: M)" },
];

/**
 * Pasek narzędzi kalendarza: nawigacja po datach, widok dzień / tydzień / miesiąc, nowa wizyta, walk-in, kasa,
 * plan dnia do druku, wyszukiwarka, lista oczekujących, wybór barbera i trybu kolorowania.
 */
export function CalendarToolbar({
    currentDate,
    selectedView,
    selectedBarberId,
    colorMode,
    barbers,
    onViewChange,
    onColorModeChange,
    onBarberChange,
    onDateChange,
    onPrev,
    onNext,
    onToday,
    onOpenShortcuts,
    onOpenNewModal,
    onOpenBlockModal,
    onOpenWalkIn,
    onOpenCashDrawer,
    onSearch,
    onPickSearchHit,
    onOpenWaitlist,
    waitlistCount,
}: CalendarToolbarProps) {
    const isTodayActive = currentDate === format(new Date(), "yyyy-MM-dd");
    const currDateObj = parseISO(currentDate);

    const dateLabel = format(currDateObj, "d MMM yyyy (EEE)", { locale: pl });

    return (
        <div className="bg-surface-container border border-surface-container-high rounded-2xl p-4 shadow-xl flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <div className={SEG} role="group" aria-label="Widok kalendarza">
                        {VIEWS.map((v) => (
                            <button
                                key={v.id}
                                type="button"
                                onClick={() => onViewChange(v.id)}
                                aria-pressed={selectedView === v.id}
                                className={`${SEG_BTN} ${selectedView === v.id ? SEG_ON : SEG_OFF}`}
                                title={v.hint}
                            >
                                {v.label}
                            </button>
                        ))}
                    </div>

                    <button
                        type="button"
                        onClick={onToday}
                        aria-pressed={isTodayActive}
                        className={isTodayActive ? `${BTN} bg-primary border-primary text-on-primary` : BTN_SECONDARY}
                        title="Przejdź do dzisiejszego dnia (skrót: T)"
                    >
                        {isTodayActive ? "Dzisiaj" : `Dziś (${format(new Date(), "EEE", { locale: pl })})`}
                    </button>

                    <div className={SEG}>
                        <button type="button" onClick={onPrev} className={`${SEG_BTN} ${SEG_OFF} px-0`} title="Poprzedni okres (skrót: ←)" aria-label="Poprzedni okres">
                            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <span className="px-2 text-xs font-semibold text-on-surface tabular-nums min-w-26 text-center capitalize" aria-live="polite">
                            {dateLabel}
                        </span>
                        <button type="button" onClick={onNext} className={`${SEG_BTN} ${SEG_OFF} px-0`} title="Następny okres (skrót: →)" aria-label="Następny okres">
                            <ChevronRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                    </div>

                    <div className="w-40">
                        <input
                            type="date"
                            value={currentDate}
                            onChange={(e) => {
                                if (e.target.value) onDateChange(e.target.value);
                            }}
                            aria-label="Wybierz datę"
                            className={fieldClass({ className: "h-11" })}
                        />
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={onOpenShortcuts}
                        className={`${BTN_SECONDARY} px-0`}
                        title="Skróty klawiszowe (skrót: ?)"
                        aria-label="Skróty klawiszowe"
                    >
                        <Keyboard className="w-4 h-4 text-primary" aria-hidden="true" />
                    </button>

                    <button
                        type="button"
                        onClick={onOpenBlockModal}
                        className={`${BTN_SECONDARY} hidden sm:inline-flex`}
                        title="Zablokuj termin (skrót: B)"
                    >
                        <CalendarOff className="w-4 h-4 text-primary" aria-hidden="true" />
                        <span>Zablokuj termin</span>
                    </button>

                    <Link
                        href={`/admin/calendar/print?date=${currentDate}${selectedBarberId !== "all" ? `&barber=${selectedBarberId}` : ""}`}
                        target="_blank"
                        className={BTN_SECONDARY}
                        title="Plan dnia do druku lub PDF – kopia na wypadek awarii"
                        aria-label="Plan dnia do druku"
                    >
                        <Printer className="w-4 h-4 text-primary" aria-hidden="true" />
                        <span className="hidden md:inline">Drukuj</span>
                    </Link>

                    <button
                        type="button"
                        onClick={onOpenCashDrawer}
                        className={BTN_SECONDARY}
                        title="Zamknij zmianę kasową (skrót: Z)"
                        aria-label="Zamknij zmianę kasową"
                    >
                        <Banknote className="w-4 h-4 text-primary" aria-hidden="true" />
                        <span className="hidden md:inline">Kasa</span>
                    </button>

                    <button
                        type="button"
                        onClick={onOpenWalkIn}
                        className={BTN_ACCENT}
                        title="Walk-in: najbliższy wolny barber (skrót: K)"
                        aria-label="Walk-in: najbliższy wolny barber"
                    >
                        <Footprints className="w-4 h-4" aria-hidden="true" />
                        <span className="hidden sm:inline">Walk-in</span>
                    </button>

                    <button type="button" onClick={onOpenNewModal} className={BTN_PRIMARY} title="Dodaj nową rezerwację (skrót: N)">
                        <Plus className="w-4 h-4 stroke-3" aria-hidden="true" />
                        <span>Nowa wizyta</span>
                    </button>
                </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-surface-container-high/60 text-xs">
                <label className="flex items-center gap-2 w-full sm:w-auto">
                    <User className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                    <span className="font-semibold text-on-surface-variant">Personel</span>
                    <select
                        value={selectedBarberId}
                        onChange={(e) => onBarberChange(e.target.value)}
                        className={fieldClass({ className: "min-w-0 flex-1 sm:flex-none sm:w-auto" })}
                    >
                        <option value="all">Wszyscy barberzy ({barbers.length})</option>
                        {barbers.map((b) => (
                            <option key={b.id} value={b.id}>
                                {b.name} {b.role ? `(${b.role})` : ""}
                            </option>
                        ))}
                    </select>
                </label>

                <div className="flex items-center gap-2 w-full min-w-0 sm:w-auto sm:flex-1 sm:min-w-[16rem] sm:max-w-md">
                    <CalendarSearch onSearch={onSearch} onPick={onPickSearchHit} />
                    <button
                        type="button"
                        onClick={onOpenWaitlist}
                        className={BTN_SECONDARY}
                        aria-label={`Lista oczekujących na ten dzień (${waitlistCount})`}
                    >
                        <ListOrdered className="w-4 h-4 text-primary" aria-hidden="true" />
                        <span className="hidden sm:inline">Oczekujący</span>
                        {waitlistCount > 0 && (
                            <span className="min-w-5 h-5 px-1.5 rounded-full bg-primary text-on-primary text-xs font-bold tabular-nums inline-flex items-center justify-center">
                                {waitlistCount > 9 ? "9+" : waitlistCount}
                            </span>
                        )}
                    </button>
                </div>

                {selectedView !== "month" && (
                    <div className="flex items-center gap-2">
                        <Palette className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                        <span className="font-semibold text-on-surface-variant" id="color-mode-label">Kolorowanie</span>
                        <div className={SEG} role="group" aria-labelledby="color-mode-label">
                            <button
                                type="button"
                                onClick={() => onColorModeChange("status")}
                                aria-pressed={colorMode === "status"}
                                className={`${SEG_BTN} ${colorMode === "status" ? SEG_ON : SEG_OFF}`}
                            >
                                Status
                            </button>
                            <button
                                type="button"
                                onClick={() => onColorModeChange("barber")}
                                aria-pressed={colorMode === "barber"}
                                className={`${SEG_BTN} ${colorMode === "barber" ? SEG_ON : SEG_OFF}`}
                            >
                                Barber
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
