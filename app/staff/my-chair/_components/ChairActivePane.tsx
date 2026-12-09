"use client";

import { useState } from "react";
import { CheckCircle2, Coins, History, ListPlus, Pencil, Play, Receipt, RotateCcw, Save, UserX } from "lucide-react";
import { Avatar } from "@/lib/ui/Avatar";
import { Money } from "@/lib/ui/Money";
import { Spinner } from "@/lib/ui/Spinner";
import { fieldClass } from "@/lib/ui/field-styles";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { EmptyState } from "@/app/admin/_kit/ui/EmptyState";
import { RESERVATION_STATUS_BADGE } from "@/lib/ui/status-tones";
import { CUT_FORMULA_FIELDS, CUT_FORMULA_LABELS, isCutFormulaEmpty } from "@/lib/clients/cut-profile";
import type { ChairClientDetails, ChairDayAppointment } from "../actions";
import { minuteToHHMM } from "../../_lib/day-key";
import { canQuickFinish } from "../../_lib/quick-finish";
import { VisitTimer } from "./VisitTimer";
import { CompletedVisitActions } from "./CompletedVisitActions";
import { BTN_DANGER_OUTLINE, BTN_GHOST, BTN_PRIMARY, BTN_SECONDARY, CARD, PANE, SECTION_LABEL } from "../../_lib/ui";

export interface ChairPaneHandlers {
    onStart: (id: string) => void;
    onUndoStart: (id: string) => void;
    onNoShow: (appointment: ChairDayAppointment) => void;
    onUndoNoShow: (id: string) => void;
    onCheckout: (id: string) => void;
    onQuickFinish: (id: string) => void;
    onCompletedChange: () => void;
    onSaveNote: (id: string, note: string) => Promise<boolean>;
    onEditFormula: () => void;
    onChangeServices: (id: string) => void;
}

interface ChairActivePaneProps extends ChairPaneHandlers {
    appointment: ChairDayAppointment | null;
    details: ChairClientDetails | undefined;
    canOperate: boolean;
    isToday: boolean;
    isPending: boolean;
}

/**
 * Panel aktywnego klienta: kim jest, co dziś robimy, jego formuła i historia, jedna główna akcja na stan.
 * Zacznij (CONFIRMED) → Rozlicz (IN_PROGRESS); wizytę opłaconą online albo z pakietu VIP kończy jedno dotknięcie, napiwek osobnym przyciskiem.
 * „Nie przyszedł” zawsze z potwierdzeniem; cofnięcia obok.
 */
export function ChairActivePane({ appointment, details, canOperate, isToday, isPending, ...h }: ChairActivePaneProps) {
    if (!appointment) {
        return (
            <section className={`${PANE} p-6`}>
                <EmptyState title="Wybierz wizytę z kolejki" description="Tu zobaczysz klienta, jego formułę i akcje wizyty." />
            </section>
        );
    }

    const a = appointment;
    const badge = RESERVATION_STATUS_BADGE[a.status] ?? { tone: "neutral" as const, label: a.status };
    const prepaid = a.paymentStatus === "PAID";

    return (
        <section aria-label={`Wizyta: ${a.client.fullName}`} className={`${PANE} flex flex-col min-h-0`}>
            <header className="p-4 md:p-5 flex items-start gap-4 border-b border-outline-variant/30">
                <Avatar seed={a.client.id} src={a.client.avatarUrl} name={a.client.fullName} size="xl" shape="rounded" />
                <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-headline text-xl font-bold truncate">{a.client.fullName}</h2>
                        <StatusBadge tone={badge.tone} pulse={"pulse" in badge ? badge.pulse : false}>
                            {badge.label}
                        </StatusBadge>
                    </div>
                    <p className="text-base font-semibold tabular-nums">
                        {minuteToHHMM(a.startMinute)}–{minuteToHHMM(a.endMinute)}
                        <span className="text-on-surface-variant font-normal"> · {a.endMinute - a.startMinute} min</span>
                    </p>
                    {a.status === "IN_PROGRESS" && a.startedAt && <VisitTimer startedAt={a.startedAt} plannedMinutes={a.endMinute - a.startMinute} />}
                    <div className="flex flex-wrap items-center gap-2 text-sm text-on-surface-variant">
                        {details ? <span>{details.previousVisitsCount > 0 ? `${details.previousVisitsCount} wcześniejszych wizyt` : "Pierwsza wizyta"}</span> : null}
                        {a.client.isGuest && <StatusBadge tone="neutral" hideDot>Walk-in</StatusBadge>}
                        {a.client.noShowCount > 0 && <StatusBadge tone="warning">Nieobecności: {a.client.noShowCount}</StatusBadge>}
                        {prepaid && <StatusBadge tone="success">Opłacona online</StatusBadge>}
                    </div>
                </div>
            </header>

            <div className="custom-scrollbar flex-1 min-h-0 overflow-y-auto p-4 md:p-5 space-y-5">
                <div className="space-y-2">
                    <p className={SECTION_LABEL}>Usługi</p>
                    <ul className={`${CARD} divide-y divide-outline-variant/30`}>
                        {a.services.map((s) => (
                            <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                                <span className="min-w-0 truncate">{s.name}</span>
                                <span className="shrink-0 text-on-surface-variant tabular-nums">{s.duration} min</span>
                            </li>
                        ))}
                        <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm font-semibold">
                            <span>Razem</span>
                            <Money amount={a.totalPrice} />
                        </li>
                    </ul>
                </div>

                <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                        <p className={SECTION_LABEL}>Formuła</p>
                        {details && canOperate && (
                            <button type="button" onClick={h.onEditFormula} className={`${BTN_GHOST} px-3`}>
                                <Pencil className="w-4 h-4 text-primary" aria-hidden /> Edytuj formułę
                            </button>
                        )}
                    </div>
                    {!details ? (
                        <div className="flex items-center gap-2 text-sm text-on-surface-variant py-2">
                            <Spinner size="sm" /> Wczytywanie karty klienta…
                        </div>
                    ) : details.cutProfile && !isCutFormulaEmpty(details.cutProfile) ? (
                        <dl className={`${CARD} grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 p-4`}>
                            {CUT_FORMULA_FIELDS.filter((f) => f !== "notes" && details.cutProfile?.[f]).map((f) => (
                                <div key={f}>
                                    <dt className="text-xs text-on-surface-variant">{CUT_FORMULA_LABELS[f]}</dt>
                                    <dd className="text-base font-semibold">{details.cutProfile?.[f]}</dd>
                                </div>
                            ))}
                            {details.cutProfile.notes && (
                                <div className="sm:col-span-2">
                                    <dt className="text-xs text-on-surface-variant">{CUT_FORMULA_LABELS.notes}</dt>
                                    <dd className="text-sm whitespace-pre-line">{details.cutProfile.notes}</dd>
                                </div>
                            )}
                            {details.cutProfile.updatedByName && (
                                <p className="sm:col-span-2 text-xs text-on-surface-variant">Ostatnio: {details.cutProfile.updatedByName}</p>
                            )}
                        </dl>
                    ) : (
                        <p className="text-sm text-on-surface-variant">Brak zapisanej formuły{canOperate ? " – zapisz ją po pierwszym strzyżeniu." : "."}</p>
                    )}
                    {details?.client.technicalNotes && (
                        <p className={`${CARD} p-4 text-sm whitespace-pre-line`}>
                            <span className="block text-xs text-on-surface-variant mb-1">Stałe uwagi</span>
                            {details.client.technicalNotes}
                        </p>
                    )}
                </div>

                {details && canOperate && <VisitNote key={a.id} initial={details.internalNotes ?? ""} onSave={(note) => h.onSaveNote(a.id, note)} />}

                {details && details.history.length > 0 && (
                    <details className="group">
                        <summary className={`${BTN_GHOST} w-full justify-start list-none`}>
                            <History className="w-4 h-4 text-primary" aria-hidden /> Historia ({details.history.length})
                        </summary>
                        <ul className="mt-2 space-y-2">
                            {details.history.map((v) => (
                                <li key={v.reservationId} className={`${CARD} px-4 py-3 text-sm`}>
                                    <p className="font-semibold tabular-nums">
                                        {v.date} <span className="font-normal text-on-surface-variant">· {v.barberName}</span>
                                    </p>
                                    <p className="text-on-surface-variant">{v.services.join(", ")}</p>
                                    {v.notes && <p className="mt-1 whitespace-pre-line">{v.notes}</p>}
                                </li>
                            ))}
                        </ul>
                    </details>
                )}
            </div>

            {canOperate && (
                <footer className="p-4 md:p-5 border-t border-outline-variant/30 flex flex-wrap items-center gap-2 bg-surface-container-low rounded-b-2xl">
                    {a.status === "CONFIRMED" && (
                        <>
                            <button type="button" className={`${BTN_PRIMARY} flex-1 basis-48`} onClick={() => h.onStart(a.id)} disabled={isPending || !isToday}>
                                <Play className="w-5 h-5" aria-hidden /> Zacznij wizytę
                            </button>
                            <button type="button" className={BTN_DANGER_OUTLINE} onClick={() => h.onNoShow(a)} disabled={isPending}>
                                <UserX className="w-5 h-5" aria-hidden /> Nie przyszedł
                            </button>
                        </>
                    )}
                    {a.status === "IN_PROGRESS" && (
                        <>
                            {canQuickFinish(a) ? (
                                <>
                                    <button type="button" className={`${BTN_PRIMARY} flex-1 basis-48`} onClick={() => h.onQuickFinish(a.id)} disabled={isPending}>
                                        <CheckCircle2 className="w-5 h-5" aria-hidden /> Zakończ wizytę · opłacona
                                    </button>
                                    <button type="button" className={BTN_SECONDARY} onClick={() => h.onCheckout(a.id)} disabled={isPending}>
                                        <Coins className="w-5 h-5 text-primary" aria-hidden /> Dodaj napiwek
                                    </button>
                                </>
                            ) : (
                                <button type="button" className={`${BTN_PRIMARY} flex-1 basis-48`} onClick={() => h.onCheckout(a.id)} disabled={isPending}>
                                    <Receipt className="w-5 h-5" aria-hidden /> Rozlicz
                                </button>
                            )}
                            <button type="button" className={BTN_SECONDARY} onClick={() => h.onChangeServices(a.id)} disabled={isPending}>
                                <ListPlus className="w-5 h-5 text-primary" aria-hidden /> Zmień usługi
                            </button>
                            <button type="button" className={BTN_GHOST} onClick={() => h.onUndoStart(a.id)} disabled={isPending}>
                                <RotateCcw className="w-4 h-4" aria-hidden /> Cofnij start
                            </button>
                        </>
                    )}
                    {a.status === "NO_SHOW" && (
                        <button type="button" className={BTN_SECONDARY} onClick={() => h.onUndoNoShow(a.id)} disabled={isPending}>
                            <RotateCcw className="w-4 h-4" aria-hidden /> Cofnij nieobecność
                        </button>
                    )}
                    {a.status === "COMPLETED" && (
                        <>
                            <p className="text-sm text-on-surface-variant basis-full">
                                Rozliczona{a.transaction ? ` · ${a.transaction.number}` : ""} · <Money amount={a.transaction?.totalAmount ?? a.totalPrice} />
                            </p>
                            <CompletedVisitActions appointment={a} isToday={isToday} onChanged={h.onCompletedChange} />
                        </>
                    )}
                    {a.status === "CONFIRMED" && !isToday && <p className="w-full text-xs text-on-surface-variant">Wizytę rozpoczniesz w dniu wizyty.</p>}
                </footer>
            )}
        </section>
    );
}

function VisitNote({ initial, onSave }: { initial: string; onSave: (note: string) => Promise<boolean> }) {
    const [value, setValue] = useState(initial);
    const [saving, setSaving] = useState(false);
    const dirty = value.trim() !== initial.trim();

    const save = async () => {
        setSaving(true);
        await onSave(value);
        setSaving(false);
    };

    return (
        <div className="space-y-2">
            <label htmlFor="visit-note" className={SECTION_LABEL}>
                Notatka do wizyty
            </label>
            <textarea
                id="visit-note"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                rows={3}
                placeholder="Np. dziś krócej na bokach, broda bez zmian"
                className={fieldClass({ className: "py-3 resize-y" })}
            />
            {dirty && (
                <button type="button" className={BTN_SECONDARY} onClick={save} disabled={saving}>
                    <Save className="w-4 h-4 text-primary" aria-hidden /> Zapisz notatkę
                </button>
            )}
        </div>
    );
}
