"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";

import { useRouter } from "next/navigation";
import { Coffee, ListPlus, LogOut, Maximize, MoreHorizontal, Play, Receipt, RefreshCw, SkipForward, Timer } from "lucide-react";
import { ChangeServicesModal } from "@/app/admin/calendar/_components/ChangeServicesModal";
import { notify } from "@/lib/ui/notify";
import { Avatar } from "@/lib/ui/Avatar";
import { BrandMarkIcon } from "@/lib/ui/BrandMark";
import { Sheet } from "@/app/admin/_kit/ui/Sheet";
import { useLiveRefresh } from "@/lib/ui/use-live-refresh";
import { CUT_FORMULA_FIELDS, CUT_FORMULA_LABELS } from "@/lib/clients/cut-profile";
import { FOCUS_PRIMARY_LABEL, resolveFocusState } from "@/lib/staff/focus-chair";
import { useNowMinute } from "@/app/admin/calendar/_components/useNowMinute";
import {
    getChairClientDetails,
    getChairDay,
    updateAppointmentStatusAction,
    type ChairClientDetails,
    type ChairDay,
    type ChairDayAppointment,
} from "../../my-chair/actions";
import { useChairActionQueue } from "../../_lib/action-queue";
import { useScreenWakeLock } from "../../_lib/station-mode";
import { useLongPress } from "../../_lib/long-press";
import { minuteToHHMM } from "../../_lib/day-key";
import { CARD, FOCUS_RING, PANE } from "../../_lib/ui";
import { useChairTools, RunningLateDialog } from "../../my-chair/_components/ChairDaySummary";
import { CheckoutPanel } from "../../my-chair/_components/CheckoutPanel";

const TOUCH = `inline-flex items-center justify-center gap-2 rounded-xl px-5 min-h-14 min-w-14 cursor-pointer select-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS_RING}`;
const SECONDARY = `${TOUCH} text-base font-semibold bg-surface-container-high text-on-surface border border-outline-variant/30 hover:bg-surface-container-highest`;
const EXIT_MS = 1500;

/**
 * Tryb fotela: duża karta bieżącego klienta, dwie kolejne wizyty i jeden główny przycisk
 * („Rozpocznij wizytę” → „Zakończ i rozlicz” → kasa → „Następny klient”). „Spóźniam się” obok,
 * „Przerwa 15 min” w „Więcej”. Bez zarobków i metryk dnia. Wyjście przez przytrzymanie przycisku.
 */
export function FocusChair({ initial }: { initial: ChairDay }) {
    const router = useRouter();
    const [day, setDay] = useState(initial);
    const [details, setDetails] = useState<Record<string, ChairClientDetails>>({});
    const [justFinishedId, setJustFinishedId] = useState<string | null>(null);
    const [checkoutId, setCheckoutId] = useState<string | null>(null);
    const [moreOpen, setMoreOpen] = useState(false);
    const [changeServicesId, setChangeServicesId] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();
    const wake = useScreenWakeLock(true);
    const nowMinute = useNowMinute(initial.fetchedAt);
    const barberArg = day.isAdminView ? day.barber.id : undefined;

    const live = useLiveRefresh<ChairDay>({
        key: `focus|${day.barber.id}`,
        load: async () => {
            const res = await getChairDay(barberArg);
            return res.success && res.data ? res.data : null;
        },
        onData: setDay,
        initialSyncedAt: initial.fetchedAt,
    });
    const refresh = () => void live.refresh();

    const queue = useChairActionQueue({
        execute: async (action) => {
            if (action.kind !== "status") return { ok: true };
            const res = await updateAppointmentStatusAction(action.reservationId, action.status, action.at);
            return res.success ? { ok: true } : { ok: false, error: res.error || "Serwer odrzucił zmianę statusu." };
        },
        onFlushed: () => refresh(),
        onRejected: (_a, error) => {
            notify.error(`Zmiana statusu nie została zapisana: ${error}`);
            refresh();
        },
    });

    const appointments = useMemo(
        () =>
            day.appointments.map((a) => {
                const pending = queue.pendingStatus[a.id];
                return pending ? { ...a, status: pending, startedAt: pending === "IN_PROGRESS" ? a.startedAt ?? new Date().toISOString() : null } : a;
            }),
        [day.appointments, queue.pendingStatus]
    );
    const focus = resolveFocusState(appointments, justFinishedId);
    const current = focus.current;
    const currentId = current?.id ?? null;
    const hasDetails = currentId ? Boolean(details[currentId]) : true;

    useEffect(() => {
        if (!currentId || hasDetails) return;
        let alive = true;
        getChairClientDetails(currentId)
            .then((res) => {
                if (alive && res.success && res.data) setDetails((prev) => ({ ...prev, [currentId]: res.data! }));
            })
            .catch(() => undefined);
        return () => {
            alive = false;
        };
    }, [currentId, hasDetails]);

    const tools = useChairTools(day, true, refresh);
    const moreRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!moreOpen) return;
        const onPointer = (e: PointerEvent) => {
            if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false);
        };
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMoreOpen(false);
        document.addEventListener("pointerdown", onPointer);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("pointerdown", onPointer);
            document.removeEventListener("keydown", onKey);
        };
    }, [moreOpen]);
    const exit = useLongPress(() => router.push("/staff/my-chair"), EXIT_MS);
    const canOperate = day.canOperate && !day.dailySchedule.isDayOff;

    const onPrimary = () => {
        if (!current || !canOperate) return;
        if (focus.primary === "START") {
            startTransition(async () => {
                const res = await queue.run({ kind: "status", reservationId: current.id, status: "IN_PROGRESS", at: new Date().toISOString() });
                if (res.state === "rejected") return void notify.error(res.error || "Nie udało się rozpocząć wizyty.");
                notify.success(res.state === "queued" ? "Wizyta rozpoczęta (zapis po powrocie sieci)." : "Wizyta rozpoczęta.");
                if (res.state === "done") refresh();
            });
        } else if (focus.primary === "CHECKOUT") {
            if (queue.pendingCount > 0 || (typeof navigator !== "undefined" && navigator.onLine === false)) {
                notify.error("Rozliczenie wymaga połączenia z siecią. Poczekaj, aż zaległe zmiany się zapiszą.");
                return;
            }
            setCheckoutId(current.id);
        } else if (focus.primary === "NEXT") {
            setJustFinishedId(null);
        }
    };

    const checkoutAppointment = checkoutId ? appointments.find((a) => a.id === checkoutId) ?? null : null;
    const finishCheckout = (transactionNumber: string | undefined) => {
        const id = checkoutId;
        setCheckoutId(null);
        setJustFinishedId(id);
        notify.success(`Rozliczono${transactionNumber ? ` ${transactionNumber}` : ""}.`);
        refresh();
    };

    const toggleFullscreen = async () => {
        setMoreOpen(false);
        try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else await document.documentElement.requestFullscreen();
        } catch {
            notify.error("Ta przeglądarka nie pozwala na pełny ekran. Dodaj stronę do ekranu głównego.");
        }
    };

    const PrimaryIcon = focus.primary === "START" ? Play : focus.primary === "CHECKOUT" ? Receipt : SkipForward;
    const d = currentId ? details[currentId] : undefined;

    return (
        <div className="min-h-dvh flex flex-col bg-background text-on-surface overflow-x-hidden" data-testid="focus-chair">
            <header className="flex items-center gap-3 px-4 md:px-6 py-3 border-b border-surface-container-high/60 bg-surface-container-lowest">
                <BrandMarkIcon className="w-7 h-7 text-primary shrink-0" />
                <div className="min-w-0 flex-1">
                    <h1 className="font-headline text-lg md:text-xl font-bold truncate">Tryb fotela · {day.barber.name}</h1>
                    <p className="text-sm text-on-surface-variant tabular-nums" aria-live="polite">
                        {minuteToHHMM(nowMinute)}
                        {day.activeBreak ? ` · przerwa do ${minuteToHHMM(day.activeBreak.endMinute)}` : ""}
                        {live.isStale ? " · dane mogą być nieaktualne" : ""}
                        {queue.pendingCount > 0 ? ` · ${queue.pendingCount} do zapisu` : ""}
                        {!wake.held ? "" : " · ekran nie wygaśnie"}
                    </p>
                </div>
                <div className="relative" ref={moreRef}>
                    <button type="button" onClick={() => setMoreOpen((v) => !v)} aria-haspopup="menu" aria-expanded={moreOpen} className={SECONDARY}>
                        <MoreHorizontal className="w-5 h-5" aria-hidden /> Więcej
                    </button>
                    {moreOpen && (
                        <div role="menu" className="absolute right-0 top-full mt-2 w-72 p-2 rounded-2xl border border-outline-variant/30 bg-surface-container shadow-xl z-50 flex flex-col gap-1">
                            {tools.usable && (
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                        setMoreOpen(false);
                                        tools.toggleBreak();
                                    }}
                                    disabled={tools.isPending}
                                    className={`${SECONDARY} justify-start border-0 bg-transparent`}
                                >
                                    <Coffee className="w-5 h-5 text-primary" aria-hidden />
                                    {day.activeBreak ? `Zakończ przerwę (${minuteToHHMM(day.activeBreak.endMinute)})` : "Przerwa 15 min"}
                                </button>
                            )}
                            {canOperate && current && (current.status === "IN_PROGRESS" || current.status === "CONFIRMED") && focus.primary !== "NEXT" && (
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                        setMoreOpen(false);
                                        setChangeServicesId(current.id);
                                    }}
                                    className={`${SECONDARY} justify-start border-0 bg-transparent`}
                                >
                                    <ListPlus className="w-5 h-5 text-primary" aria-hidden /> Zmień usługi
                                </button>
                            )}
                            <button type="button" role="menuitem" onClick={toggleFullscreen} className={`${SECONDARY} justify-start border-0 bg-transparent`}>
                                <Maximize className="w-5 h-5 text-primary" aria-hidden /> Pełny ekran
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                    setMoreOpen(false);
                                    refresh();
                                }}
                                className={`${SECONDARY} justify-start border-0 bg-transparent`}
                            >
                                <RefreshCw className="w-5 h-5 text-primary" aria-hidden /> Odśwież
                            </button>
                        </div>
                    )}
                </div>
                <button
                    type="button"
                    {...exit.handlers}
                    aria-describedby="focus-exit-hint"
                    className={`${SECONDARY} relative overflow-hidden`}
                    style={{ touchAction: "none" }}
                >
                    <span aria-hidden className="absolute inset-y-0 left-0 bg-primary/25" style={{ width: `${exit.progress * 100}%` }} />
                    <LogOut className="w-5 h-5 relative" aria-hidden />
                    <span className="relative hidden sm:inline">Wyjdź z trybu fotela</span>
                    <span className="relative sm:hidden">Wyjdź</span>
                </button>
                <span id="focus-exit-hint" className="sr-only">
                    Przytrzymaj przez 1,5 sekundy, aby wyjść.
                </span>
            </header>

            <main className="flex-1 w-full max-w-5xl mx-auto px-4 md:px-6 py-5 flex flex-col gap-5 min-w-0">
                {day.dailySchedule.isDayOff ? (
                    <div className={`${CARD} p-8 text-center text-lg`}>Dziś masz dzień wolny.</div>
                ) : current ? (
                    <section aria-label={`Bieżący klient: ${current.client.fullName}`} className={`${CARD} p-5 md:p-7 space-y-5`}>
                        <div className="flex items-center gap-4 min-w-0">
                            <Avatar seed={current.client.id} src={current.client.avatarUrl} name={current.client.fullName} size="2xl" />
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-primary">
                                    {current.status === "IN_PROGRESS" ? "W fotelu" : focus.primary === "NEXT" || focus.primary === "NONE" ? "Rozliczono" : "Następny"}
                                </p>
                                <h2 className="font-headline text-3xl md:text-4xl font-black truncate">{current.client.fullName}</h2>
                                <p className="text-lg text-on-surface-variant tabular-nums">
                                    {minuteToHHMM(current.startMinute)}–{minuteToHHMM(current.endMinute)}
                                </p>
                            </div>
                        </div>
                        <ul className="flex flex-wrap gap-2" aria-label="Usługi">
                            {current.services.map((s) => (
                                <li key={s.id} className="px-3 py-2 rounded-xl bg-surface-container-high text-base font-semibold">
                                    {s.name} <span className="text-on-surface-variant font-normal tabular-nums">{s.duration} min</span>
                                </li>
                            ))}
                        </ul>
                        <ClientNotes details={d} />
                    </section>
                ) : (
                    <div className={`${CARD} p-8 text-center text-lg text-on-surface-variant`}>Na dziś nie ma więcej wizyt.</div>
                )}

                <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                    <button
                        type="button"
                        onClick={onPrimary}
                        disabled={!canOperate || focus.primary === "NONE" || isPending}
                        className={`${TOUCH} min-h-20 text-xl font-black bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary shadow-lg shadow-primary/20 rounded-xl transition-colors`}
                        data-testid="focus-primary"
                    >
                        <PrimaryIcon className="w-6 h-6" aria-hidden />
                        {FOCUS_PRIMARY_LABEL[focus.primary]}
                    </button>
                    <button type="button" onClick={tools.openLate} disabled={!tools.usable || tools.isPending} className={`${SECONDARY} min-h-20 text-lg`}>
                        <Timer className="w-6 h-6 text-primary" aria-hidden /> Spóźniam się
                    </button>
                </div>
                {!day.canOperate && <p className="text-sm text-on-surface-variant">Podgląd fotela innego barbera – akcje są wyłączone.</p>}

                {focus.upNext.length > 0 && (
                    <section aria-label="Kolejni klienci" className="space-y-3">
                        <h2 className="font-label text-xs font-bold uppercase tracking-label text-on-surface-variant/70">Dalej</h2>
                        <ol className="grid gap-3 sm:grid-cols-2">
                            {focus.upNext.map((a) => (
                                <UpNextCard key={a.id} a={a} />
                            ))}
                        </ol>
                    </section>
                )}
            </main>

            <Sheet
                isOpen={checkoutAppointment !== null}
                onClose={() => setCheckoutId(null)}
                side="bottom"
                title={checkoutAppointment ? `Rozliczenie ${minuteToHHMM(checkoutAppointment.startMinute)}` : "Rozliczenie"}
                bodyClassName="p-0"
            >
                {checkoutAppointment && (
                    <div className="max-h-[85dvh] flex flex-col">
                        <CheckoutPanel key={checkoutAppointment.id} appointment={checkoutAppointment} onCancel={() => setCheckoutId(null)} onDone={finishCheckout} />
                    </div>
                )}
            </Sheet>

            <RunningLateDialog isOpen={tools.lateOpen} onClose={tools.closeLate} barberArg={tools.barberArg} onDone={refresh} />
            <ChangeServicesModal reservationId={changeServicesId} onClose={() => setChangeServicesId(null)} onChanged={refresh} />
        </div>
    );
}

/** Notatki i formuła strzyżenia – to, czego barber potrzebuje przy lustrze. */
function ClientNotes({ details }: { details: ChairClientDetails | undefined }) {
    if (!details) return <p className="text-sm text-on-surface-variant">Wczytywanie karty klienta…</p>;
    const formula = CUT_FORMULA_FIELDS.map((f) => [f, details.cutProfile?.[f]] as const).filter(([, v]) => v);
    const notes = [details.internalNotes, details.client.technicalNotes].filter(Boolean) as string[];
    if (formula.length === 0 && notes.length === 0) return <p className="text-sm text-on-surface-variant">Brak notatek i formuły strzyżenia.</p>;
    return (
        <div className="grid gap-3 md:grid-cols-2">
            {formula.length > 0 && (
                <dl className={`${PANE} p-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-base`}>
                    {formula.map(([f, v]) => (
                        <div key={f} className="contents">
                            <dt className="text-on-surface-variant">{CUT_FORMULA_LABELS[f]}</dt>
                            <dd className="font-semibold break-words">{v}</dd>
                        </div>
                    ))}
                </dl>
            )}
            {notes.length > 0 && (
                <div className={`${PANE} p-4 space-y-2 text-base`}>
                    {notes.map((n, i) => (
                        <p key={i} className="break-words whitespace-pre-line">
                            {n}
                        </p>
                    ))}
                </div>
            )}
        </div>
    );
}

function UpNextCard({ a }: { a: ChairDayAppointment }) {
    return (
        <li className={`${CARD} p-4 flex items-center gap-3 min-w-0`}>
            <Avatar seed={a.client.id} src={a.client.avatarUrl} name={a.client.fullName} size="lg" />
            <div className="min-w-0">
                <p className="font-headline text-lg font-bold truncate">{a.client.fullName}</p>
                <p className="text-sm text-on-surface-variant tabular-nums truncate">
                    {minuteToHHMM(a.startMinute)} · {a.services.map((s) => s.name).join(", ")}
                </p>
            </div>
        </li>
    );
}
