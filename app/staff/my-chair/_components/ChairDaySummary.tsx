"use client";

import { useState, useTransition, type ReactNode } from "react";
import { AlertTriangle, Clock, Coffee, Eye, EyeOff, Timer } from "lucide-react";
import { formatPLN } from "@/lib/format";
import { notify } from "@/lib/ui/notify";
import { Modal } from "@/app/admin/_kit/ui/Modal";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import type { RunningLatePlan } from "@/lib/calendar/running-late";
import { endQuickBreakAction, markMyselfRunningLateAction, previewRunningLateAction, startQuickBreakAction, type ChairDay } from "../actions";
import { minuteToHHMM } from "../../_lib/day-key";
import { KeyHint } from "../../_lib/KeyHint";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, FOCUS_RING, PANE, SECTION_LABEL } from "../../_lib/ui";

const LATE_MINUTES = [5, 10, 15, 20, 30] as const;

interface ChairDaySummaryProps {
    day: ChairDay;
    masked: boolean;
    onReveal: () => void;
    onHide: () => void;
    tools: ReactNode;
}

function Amount({ value, masked }: { value: number; masked: boolean }) {
    return masked ? (
        <span className="tabular-nums" aria-label="Kwota ukryta">
            •••• zł
        </span>
    ) : (
        <span className="tabular-nums">{formatPLN(value)}</span>
    );
}

/** Podsumowanie dnia (grafik, liczniki, zarobki z księgi) i narzędzia: przerwa 15 min, „Spóźniam się”. */
export function ChairDaySummary({ day, masked, onReveal, onHide, tools }: ChairDaySummaryProps) {
    const s = day.dailySchedule;
    const m = day.metrics;
    const e = day.earnings;

    return (
        <section aria-label="Podsumowanie dnia" className="space-y-3">
            {tools}

            <div className={`${PANE} p-4 space-y-3`}>
                <p className={SECTION_LABEL}>Grafik</p>
                {s.isDayOff || !s.workHours ? (
                    <p className="text-sm text-on-surface-variant">{s.dayOffReason || "Dzień wolny"}</p>
                ) : (
                    <p className="flex items-center gap-2 text-lg font-semibold tabular-nums">
                        <Clock className="w-4 h-4 text-primary" aria-hidden />
                        {minuteToHHMM(s.workHours.startMinute)}–{minuteToHHMM(s.workHours.endMinute)}
                    </p>
                )}
                {s.breaks.length > 0 && (
                    <ul className="space-y-1">
                        {s.breaks.map((b, i) => (
                            <li key={`${b.startMinute}-${i}`} className="flex items-center gap-2 text-sm text-on-surface-variant tabular-nums">
                                <Coffee className="w-4 h-4 text-primary shrink-0" aria-hidden />
                                {minuteToHHMM(b.startMinute)}–{minuteToHHMM(b.endMinute)} · {b.name}
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className={`${PANE} p-4 space-y-3`}>
                <p className={SECTION_LABEL}>Dzień</p>
                <dl className="grid grid-cols-3 gap-2 text-center">
                    {[
                        { label: "Gotowe", value: `${m.completedCount}/${m.totalCount}` },
                        { label: "W fotelu", value: String(m.inProgressCount) },
                        { label: "Czeka", value: String(m.upcomingCount) },
                    ].map((x) => (
                        <div key={x.label} className={`${CARD} px-2 py-3`}>
                            <dt className="text-xs text-on-surface-variant">{x.label}</dt>
                            <dd className="font-headline text-xl font-black tabular-nums">{x.value}</dd>
                        </div>
                    ))}
                </dl>
            </div>

            {e && (
                <div className={`${PANE} p-4 space-y-3`}>
                    <div className="flex items-center justify-between gap-2">
                        <p className={SECTION_LABEL}>Zarobki dnia</p>
                        <button
                            type="button"
                            onClick={masked ? onReveal : onHide}
                            aria-pressed={!masked}
                            className={`inline-flex items-center gap-1.5 min-h-11 px-3 rounded-xl text-xs font-semibold text-on-surface-variant hover:bg-surface-container ${FOCUS_RING}`}
                        >
                            {masked ? <Eye className="w-4 h-4" aria-hidden /> : <EyeOff className="w-4 h-4" aria-hidden />}
                            {masked ? "Pokaż" : "Ukryj"}
                        </button>
                    </div>
                    <p className="font-headline text-2xl font-black text-primary">
                        <Amount value={e.estimatedCommission} masked={masked} />
                    </p>
                    <dl className="space-y-1 text-sm">
                        <div className="flex justify-between gap-2">
                            <dt className="text-on-surface-variant">Usługi ({e.servicePercent}%)</dt>
                            <dd><Amount value={e.services} masked={masked} /></dd>
                        </div>
                        <div className="flex justify-between gap-2">
                            <dt className="text-on-surface-variant">Napiwki</dt>
                            <dd><Amount value={e.tips} masked={masked} /></dd>
                        </div>
                        {e.refundsDeducted > 0 && (
                            <div className="flex justify-between gap-2">
                                <dt className="text-on-surface-variant">Zwroty</dt>
                                <dd className="text-danger-fg">−<Amount value={e.refundsDeducted} masked={masked} /></dd>
                            </div>
                        )}
                    </dl>
                    <p className="text-xs text-on-surface-variant">Prowizja i napiwki z {e.settledCount} rozliczonych wizyt. Wypłatę liczą Raporty.</p>
                </div>
            )}
        </section>
    );
}

/** Stan narzędzi dnia (przerwa 15 min, „Spóźniam się”) — jeden na stanowisko, współdzielony z przyciskami i skrótami. */
export function useChairTools(day: ChairDay, isToday: boolean, onChanged: () => void) {
    const [isPending, startTransition] = useTransition();
    const [lateOpen, setLateOpen] = useState(false);
    const usable = isToday && day.canOperate && !day.dailySchedule.isDayOff;
    const barberArg = day.isAdminView ? day.barber.id : undefined;
    const onBreak = Boolean(day.activeBreak);

    const toggleBreak = () => {
        if (!usable || isPending) return;
        startTransition(async () => {
            const res = onBreak ? await endQuickBreakAction(barberArg) : await startQuickBreakAction(barberArg);
            if (!res.success) {
                notify.error(res.error || "Nie udało się.");
                return;
            }
            notify.success(onBreak ? "Przerwa zakończona — kalendarz otwarty." : `Przerwa do ${"until" in res ? res.until : ""}.`);
            onChanged();
        });
    };

    const openLate = () => {
        if (usable) setLateOpen(true);
    };

    return { usable, isPending, toggleBreak, lateOpen, openLate, closeLate: () => setLateOpen(false), barberArg };
}

export type ChairToolsState = ReturnType<typeof useChairTools>;

/** Narzędzia dnia: przerwa 15 min / zakończ przerwę i „Spóźniam się” (okno renderuje stanowisko — `RunningLateDialog`). */
export function ChairTools({ day, tools }: { day: ChairDay; tools: ChairToolsState }) {
    if (!tools.usable) return null;
    return (
        <div className={`${PANE} p-3 grid grid-cols-2 gap-2 [&>button]:px-2`}>
            <button type="button" onClick={tools.toggleBreak} disabled={tools.isPending} className={day.activeBreak ? BTN_PRIMARY : BTN_SECONDARY} aria-pressed={Boolean(day.activeBreak)} aria-keyshortcuts="B">
                <Coffee className="w-5 h-5 shrink-0" aria-hidden />
                <span className="leading-tight text-center">{day.activeBreak ? `Zakończ przerwę (${minuteToHHMM(day.activeBreak.endMinute)})` : "Przerwa 15 min"}</span>
                <KeyHint k="B" />
            </button>
            <button type="button" onClick={tools.openLate} disabled={tools.isPending} className={BTN_SECONDARY} aria-keyshortcuts="L">
                <Timer className="w-5 h-5 text-primary shrink-0" aria-hidden />
                <span className="leading-tight text-center">Spóźniam się</span>
                <KeyHint k="L" />
            </button>
        </div>
    );
}

/** „Spóźniam się”: wybór minut → podgląd (ile wizyt, ile e-maili) → potwierdzenie. Bez podglądu nic nie wychodzi. */
export function RunningLateDialog({ isOpen, onClose, barberArg, onDone }: { isOpen: boolean; onClose: () => void; barberArg?: string; onDone: () => void }) {
    const [minutes, setMinutes] = useState<number | null>(null);
    const [plan, setPlan] = useState<RunningLatePlan | null>(null);
    const [isPending, startTransition] = useTransition();

    const close = () => {
        setMinutes(null);
        setPlan(null);
        onClose();
    };

    const pick = (m: number) => {
        setMinutes(m);
        setPlan(null);
        startTransition(async () => {
            const res = await previewRunningLateAction(m, barberArg);
            if (res.success && res.data) setPlan(res.data);
            else notify.error(res.error || "Nie udało się przygotować podglądu.");
        });
    };

    const confirm = () => {
        if (!minutes) return;
        startTransition(async () => {
            const res = await markMyselfRunningLateAction(minutes, barberArg);
            if (!res.success || !res.data) {
                notify.error(res.error || "Nie udało się przesunąć wizyt.");
                return;
            }
            const emailed = res.data.shifted.filter((x) => x.notified === "EMAIL").length;
            notify.success(res.data.shifted.length === 0 ? "Brak dalszych wizyt do przesunięcia." : `Przesunięto ${res.data.shifted.length} wiz. o ${minutes} min (e-mail: ${emailed}).`);
            close();
            onDone();
        });
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={close}
            title="Spóźniam się"
            subtitle="Przesuniemy Twoje dzisiejsze wizyty i powiadomimy klientów."
            size="md"
            footer={
                <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" className={BTN_SECONDARY} onClick={close}>
                        Anuluj
                    </button>
                    <button type="button" className={BTN_PRIMARY} onClick={confirm} disabled={!plan || isPending || (plan.shifts.length === 0 && !plan.extendedInProgressId)}>
                        Przesuń i powiadom
                    </button>
                </div>
            }
        >
            <div className="space-y-4">
                <div role="radiogroup" aria-label="O ile minut" className="grid grid-cols-5 gap-2">
                    {LATE_MINUTES.map((m) => (
                        <button
                            key={m}
                            type="button"
                            role="radio"
                            aria-checked={minutes === m}
                            onClick={() => pick(m)}
                            className={`min-h-12 pointer-coarse:min-h-14 rounded-xl text-sm font-bold tabular-nums transition-colors ${FOCUS_RING} ${
                                minutes === m ? "bg-primary text-on-primary" : "bg-surface-container-high text-on-surface hover:bg-surface-container-highest"
                            }`}
                        >
                            +{m}
                        </button>
                    ))}
                </div>

                {minutes && !plan && isPending && <p className="text-sm text-on-surface-variant">Liczę…</p>}

                {plan && (
                    <div className="space-y-3">
                        <p className="text-sm">
                            {plan.shifts.length === 0 ? (
                                plan.extendedInProgressId ? "Wydłużymy tylko bieżącą wizytę — dalszych wizyt dziś nie ma." : "Brak wizyt do przesunięcia."
                            ) : (
                                <>
                                    Przesuniemy <strong className="tabular-nums">{plan.shifts.length}</strong> wiz. o {plan.minutes} min. Wszyscy klienci dostaną powiadomienie w aplikacji,{" "}
                                    <strong className="tabular-nums">{plan.emailCount}</strong> także e-mail.
                                </>
                            )}
                        </p>
                        {plan.shifts.length > 0 && (
                            <ul className={`${CARD} divide-y divide-outline-variant/30`}>
                                {plan.shifts.map((x) => (
                                    <li key={x.reservationId} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                                        <span className="min-w-0 truncate">{x.clientName}</span>
                                        <span className="shrink-0 tabular-nums">
                                            <span className="text-on-surface-variant line-through mr-2">{x.oldTime}</span>
                                            {x.newTime}
                                        </span>
                                        {!x.emailEligible && <StatusBadge tone="muted" hideDot>bez e-maila</StatusBadge>}
                                    </li>
                                ))}
                            </ul>
                        )}
                        {plan.overflowAfterWorkEnd.length > 0 && (
                            <p className="flex items-start gap-2 text-sm text-warning-fg">
                                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                                {plan.overflowAfterWorkEnd.length} wiz. skończy się po godzinach pracy — ustal to z recepcją.
                            </p>
                        )}
                    </div>
                )}
            </div>
        </Modal>
    );
}
