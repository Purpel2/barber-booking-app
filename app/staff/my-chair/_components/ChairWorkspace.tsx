"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { CheckCircle2, ChevronRight, Coins, Play, Receipt } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { Avatar } from "@/lib/ui/Avatar";
import { Sheet } from "@/app/admin/_kit/ui/Sheet";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive/ConfirmDestructive";
import { ChangeServicesModal } from "@/app/admin/calendar/_components/ChangeServicesModal";
import { useNowMinute } from "@/app/admin/calendar/_components/useNowMinute";
import { finalizeAppointmentCheckoutAction, getAppointmentCheckoutDetails } from "@/app/admin/calendar/checkout-actions";
import {
    getChairClientDetails,
    getChairDay,
    saveClientChairNoteAction,
    undoNoShowAction,
    updateAppointmentStatusAction,
    type ChairClientDetails,
    type ChairDay,
    type ChairDayAppointment,
} from "../actions";
import type { ClientCutProfileView } from "@/lib/clients/cut-profile";
import { upsertClientCutProfile } from "../cut-profile-actions";
import { useLiveRefresh } from "@/lib/ui/use-live-refresh";
import { useChairActionQueue, type QueuedChairAction } from "../../_lib/action-queue";
import { canQuickFinish } from "../../_lib/quick-finish";
import { useIdleCallback, usePrivacyMask, useStationMode } from "../../_lib/station-mode";
import { minuteToHHMM } from "../../_lib/day-key";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, FOCUS_RING } from "../../_lib/ui";
import { ChairContextBar } from "./ChairContextBar";
import { ChairQueue, type QueueFilter } from "./ChairQueue";
import { ChairActivePane, type ChairPaneHandlers } from "./ChairActivePane";
import { ChairDaySummary, ChairTools, RunningLateDialog, useChairTools } from "./ChairDaySummary";
import { CheckoutPanel } from "./CheckoutPanel";
import { ClientCutProfileEditSheet, type CutFormulaDraft } from "./ClientCutProfileEditSheet";
import { setPreviewBarberCookie } from "@/lib/staff/preview-barber";
import { useRouter } from "next/navigation";

const MD_QUERY = "(min-width: 768px)";

/**
 * Stanowisko barbera, jeden układ na trzy urządzenia:
 * - telefon (< md): karta „teraz” i kolejka, szczegóły klienta w arkuszu od dołu,
 * - tablet (md–xl): kolejka 40% | aktywny klient 60%; narzędzia i podsumowanie pod kolejką,
 * - desktop (≥ xl): kolejka 320 px | klient do 720 px | podsumowanie dnia 320 px, maks. 1600 px.
 * Dane: getChairDay co 30 s (useLiveRefresh), szczegóły klienta na żądanie (getChairClientDetails).
 */
export function ChairWorkspace({ initial }: { initial: ChairDay }) {
    const [day, setDay] = useState<ChairDay>(initial);
    const [date, setDate] = useState(initial.selectedDate);
    const [barberId, setBarberId] = useState(initial.barber.id);
    const [manualSelection, setManualSelection] = useState<string | null>(null);
    const [filter, setFilter] = useState<QueueFilter>("ALL");
    const [details, setDetails] = useState<Record<string, ChairClientDetails>>({});
    const [sheetOpen, setSheetOpen] = useState(false);
    const [checkoutId, setCheckoutId] = useState<string | null>(null);
    const [noShowTarget, setNoShowTarget] = useState<ChairDayAppointment | null>(null);
    const [formula, setFormula] = useState<{ open: boolean; retry: CutFormulaDraft | null }>({ open: false, retry: null });
    const [isPending, startTransition] = useTransition();
    const [changeServicesId, setChangeServicesId] = useState<string | null>(null);

    const station = useStationMode();
    const privacy = usePrivacyMask(station.enabled);
    const nowMinute = useNowMinute(initial.fetchedAt);
    const isToday = date === day.todayKey;

    const live = useLiveRefresh<ChairDay>({
        key: `${barberId}|${date}`,
        load: async () => {
            const res = await getChairDay(day.isAdminView ? barberId : undefined, date);
            if (!res.success && res.error) notify.error(res.error, { id: "chair-day-error" });
            return res.success && res.data ? res.data : null;
        },
        onData: setDay,
        initialSyncedAt: initial.fetchedAt,
    });

    const queue = useChairActionQueue({
        execute: async (action: QueuedChairAction) => {
            if (action.kind === "status") {
                const res = await updateAppointmentStatusAction(action.reservationId, action.status, action.at);
                return res.success ? { ok: true } : { ok: false, error: res.error || "Serwer odrzucił zmianę statusu." };
            }
            const res = await saveClientChairNoteAction(action.reservationId, action.note);
            return res.success ? { ok: true } : { ok: false, error: res.error || "Serwer odrzucił notatkę." };
        },
        onFlushed: (n) => {
            notify.success(`Połączenie wróciło – zapisano ${n} ${n === 1 ? "zmianę" : "zmiany"}.`);
            void live.refresh();
        },
        onRejected: (action, error) => {
            notify.error(`${action.kind === "note" ? "Notatka" : "Zmiana statusu"} nie została zapisana: ${error}`);
            void live.refresh();
        },
    });

    const appointments = useMemo(() => {
        const list = day.selectedDate === date ? day.appointments : [];
        if (Object.keys(queue.pendingStatus).length === 0) return list;
        return list.map((a) => {
            const pending = queue.pendingStatus[a.id];
            return pending ? { ...a, status: pending, startedAt: pending === "IN_PROGRESS" ? a.startedAt ?? new Date().toISOString() : null } : a;
        });
    }, [day, date, queue.pendingStatus]);
    const selected = useMemo(() => {
        const byId = (id: string | null) => (id ? appointments.find((a) => a.id === id) ?? null : null);
        return byId(manualSelection) ?? byId(day.activeReservationId) ?? byId(day.nextReservationId) ?? appointments[0] ?? null;
    }, [appointments, manualSelection, day.activeReservationId, day.nextReservationId]);

    const loadDetails = useCallback(async (reservationId: string) => {
        const res = await getChairClientDetails(reservationId);
        if (res.success && res.data) setDetails((prev) => ({ ...prev, [reservationId]: res.data! }));
    }, []);

    const selectedId = selected?.id ?? null;
    const hasDetails = selectedId ? Boolean(details[selectedId]) : true;
    useEffect(() => {
        if (!selectedId || hasDetails) return;
        let alive = true;
        getChairClientDetails(selectedId)
            .then((res) => {
                if (alive && res.success && res.data) setDetails((prev) => ({ ...prev, [selectedId]: res.data! }));
            })
            .catch(() => undefined);
        return () => {
            alive = false;
        };
    }, [selectedId, hasDetails]);

    const changeDate = (next: string) => {
        setDate(next);
        setManualSelection(null);
        setFilter("ALL");
    };
    const router = useRouter();
    const changeBarber = (next: string) => {
        setPreviewBarberCookie(next);
        router.refresh();
        setBarberId(next);
        setManualSelection(null);
        setDetails({});
    };

    useIdleCallback(station.enabled && (!isToday || manualSelection !== null), () => {
        setDate(day.todayKey);
        setManualSelection(null);
        setFilter("ALL");
    });

    const select = (id: string) => {
        setManualSelection(id);
        if (checkoutId && checkoutId !== id) setCheckoutId(null);
        if (!window.matchMedia(MD_QUERY).matches) setSheetOpen(true);
    };

    const afterAction = () => void live.refresh();
    const tools = useChairTools(day, isToday, afterAction);

    const openCheckout = (id: string) => {
        setManualSelection(id);
        setCheckoutId(id);
        if (!window.matchMedia(MD_QUERY).matches) setSheetOpen(true);
    };
    const checkoutAppointment = checkoutId ? appointments.find((a) => a.id === checkoutId) ?? null : null;

    const handlers: ChairPaneHandlers = {
        onStart: (id) =>
            startTransition(async () => {
                const res = await queue.run({ kind: "status", reservationId: id, status: "IN_PROGRESS", at: new Date().toISOString() });
                if (res.state === "rejected") return void notify.error(res.error || "Nie udało się rozpocząć wizyty.");
                notify.undo(res.state === "queued" ? "Wizyta rozpoczęta (zapis po powrocie sieci)." : "Wizyta rozpoczęta.", async () => {
                    const undo = await queue.run({ kind: "status", reservationId: id, status: "CONFIRMED", at: new Date().toISOString() });
                    if (undo.state === "rejected") notify.error(undo.error || "Nie udało się cofnąć.");
                    afterAction();
                });
                setManualSelection(id);
                if (res.state === "done") afterAction();
            }),
        onUndoStart: (id) =>
            startTransition(async () => {
                const res = await queue.run({ kind: "status", reservationId: id, status: "CONFIRMED", at: new Date().toISOString() });
                if (res.state === "rejected") return void notify.error(res.error || "Nie udało się cofnąć startu.");
                if (res.state === "done") afterAction();
            }),
        onNoShow: (a) => setNoShowTarget(a),
        onUndoNoShow: (id) =>
            startTransition(async () => {
                const res = await undoNoShowAction(id);
                if (!res.success) return void notify.error(res.error || "Nie udało się cofnąć nieobecności.");
                notify.success(res.strikeReverted ? "Cofnięto nieobecność i ostrzeżenie." : "Cofnięto nieobecność.");
                afterAction();
            }),
        onCheckout: (id) => {
            if (queue.pendingCount > 0 || (typeof navigator !== "undefined" && navigator.onLine === false)) {
                notify.error("Rozliczenie wymaga połączenia z siecią. Poczekaj, aż zaległe zmiany się zapiszą.");
                return;
            }
            openCheckout(id);
        },
        onQuickFinish: (id) => {
            if (queue.pendingCount > 0 || (typeof navigator !== "undefined" && navigator.onLine === false)) {
                notify.error("Rozliczenie wymaga połączenia z siecią. Poczekaj, aż zaległe zmiany się zapiszą.");
                return;
            }
            startTransition(async () => {
                try {
                    const details = await getAppointmentCheckoutDetails(id);
                    if (!details.data) return void notify.error(details.error || "Nie udało się wczytać rachunku.");
                    if (details.data.servicesDue > 0) {
                        notify.info(`Do dopłaty ${details.data.servicesDue.toFixed(2).replace(".", ",")} zł – wybierz formę płatności.`);
                        openCheckout(id);
                        return;
                    }
                    const res = await finalizeAppointmentCheckoutAction({
                        reservationId: id,
                        discountType: "NONE",
                        discountValue: 0,
                        tipAmount: details.data.existingTransaction?.tipAmount ?? 0,
                        payments: [],
                        paymentType: "CARD",
                    });
                    if (res.error || !res.success) return void notify.error(res.error || "Nie udało się zakończyć wizyty.");
                    finishCheckout(res.transactionNumber, res.totalAmount ?? 0);
                } catch {
                    notify.error("Brak połączenia – wizyta nie została zakończona.");
                }
            });
        },
        onCompletedChange: afterAction,
        onEditFormula: () => setFormula({ open: true, retry: null }),
        onChangeServices: (id) => {
            if (typeof navigator !== "undefined" && navigator.onLine === false) return void notify.error("Zmiana usług wymaga połączenia z siecią.");
            setChangeServicesId(id);
        },
        onSaveNote: async (id, note) => {
            const res = await queue.run({ kind: "note", reservationId: id, note, at: new Date().toISOString() });
            if (res.state === "rejected") {
                notify.error(res.error || "Nie udało się zapisać notatki.");
                return false;
            }
            if (res.state === "queued") {
                notify.success("Brak sieci – notatka zapisze się automatycznie po powrocie połączenia.");
                return true;
            }
            notify.success("Notatka zapisana.");
            await loadDetails(id);
            return true;
        },
    };

    const confirmNoShow = async () => {
        const target = noShowTarget;
        if (!target) return;
        setNoShowTarget(null);
        const res = await updateAppointmentStatusAction(target.id, "NO_SHOW");
        if (!res.success) return void notify.error(res.error || "Nie udało się oznaczyć nieobecności.");
        const ns = res.noShow;
        const detail = ns?.alreadyRecorded
            ? "Wizyta była już oznaczona."
            : ns?.isBypassed
                ? "Klient zaufany – bez ostrzeżenia."
                : ns?.newCount != null && ns.maxStrikes != null
                    ? `Ostrzeżenie ${ns.newCount}/${ns.maxStrikes}${ns.willBlock ? " – konto zablokowane." : "."}`
                    : "";
        notify.undo(`Oznaczono nieobecność. ${detail}`.trim(), async () => {
            const undo = await undoNoShowAction(target.id);
            if (undo.success) notify.success(undo.strikeReverted ? "Cofnięto nieobecność i ostrzeżenie." : "Cofnięto nieobecność.");
            else notify.error(undo.error || "Nie udało się cofnąć.");
            afterAction();
        });
        afterAction();
    };

    const selectedDetails = selected ? details[selected.id] : undefined;
    const saveFormula = async (draft: CutFormulaDraft): Promise<boolean> => {
        if (!selectedDetails) return false;
        const clientId = selectedDetails.client.id;
        const previous = selectedDetails.cutProfile;
        const patchClient = (profile: ClientCutProfileView | null) =>
            setDetails((prev) => {
                const next = { ...prev };
                for (const [id, d] of Object.entries(prev)) if (d.client.id === clientId) next[id] = { ...d, cutProfile: profile };
                return next;
            });
        const optimistic: ClientCutProfileView = {
            sides: draft.sides.trim() || null,
            fade: draft.fade.trim() || null,
            top: draft.top.trim() || null,
            beard: draft.beard.trim() || null,
            product: draft.product.trim() || null,
            notes: draft.notes.trim() || null,
            updatedAt: previous?.updatedAt ?? null,
            updatedByName: previous?.updatedByName ?? null,
        };
        patchClient(optimistic);
        setFormula({ open: false, retry: null });

        const res = await upsertClientCutProfile(clientId, draft);
        if (!res.success || !res.data) {
            patchClient(previous);
            setFormula({ open: true, retry: draft });
            notify.error(res.error || "Nie udało się zapisać formuły.");
            return false;
        }
        patchClient(res.data);
        notify.success("Formuła zapisana.");
        return true;
    };

    const finishCheckout = (transactionNumber: string | undefined, total: number) => {
        setCheckoutId(null);
        setSheetOpen(false);
        notify.success(`Rozliczono${transactionNumber ? ` ${transactionNumber}` : ""} · ${total.toFixed(2).replace(".", ",")} zł`);
        afterAction();
    };

    const pane = checkoutAppointment ? (
        <CheckoutPanel key={checkoutAppointment.id} appointment={checkoutAppointment} onCancel={() => setCheckoutId(null)} onDone={finishCheckout} />
    ) : (
        <ChairActivePane
            appointment={selected}
            details={selectedDetails}
            canOperate={day.canOperate}
            isToday={isToday}
            isPending={isPending}
            {...handlers}
        />
    );
    const summary = (
        <ChairDaySummary day={day} masked={privacy.masked} onReveal={privacy.reveal} onHide={privacy.hide} tools={<ChairTools day={day} tools={tools} />} />
    );
    const focus = isToday ? appointments.find((a) => a.id === day.activeReservationId) ?? appointments.find((a) => a.id === day.nextReservationId) ?? null : null;

    return (
        <>
            <ChairContextBar day={day} date={date} onDateChange={changeDate} selectedBarberId={barberId} onBarberChange={changeBarber} live={live} />

            {queue.pendingCount > 0 && (
                <div role="status" className="mx-4 md:mx-6 mt-3 rounded-xl border border-warning-border bg-warning-bg px-4 py-3 text-sm text-warning-fg flex flex-wrap items-center justify-between gap-2">
                    <span>
                        Brak połączenia: {queue.pendingCount} {queue.pendingCount === 1 ? "zmiana czeka" : "zmiany czekają"} na zapis. Rozliczenie wymaga sieci.
                    </span>
                    <button type="button" onClick={() => void queue.flush()} className="min-h-11 px-3 rounded-xl border border-warning-border font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                        Spróbuj teraz
                    </button>
                </div>
            )}

            <main
                aria-busy={live.isSyncing}
                className="max-w-400 mx-auto px-4 md:px-6 py-4 grid gap-4 items-start md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:grid-cols-[minmax(300px,360px)_minmax(0,720px)_minmax(280px,320px)] 2xl:grid-cols-[400px_minmax(0,800px)_360px] xl:justify-center"
            >
                <div className="space-y-4 min-w-0">
                    {focus && <MobileNowCard appointment={focus} canOperate={day.canOperate} onOpen={() => select(focus.id)} onStart={handlers.onStart} onCheckout={openCheckout} onQuickFinish={handlers.onQuickFinish} isPending={isPending} />}
                    <ChairQueue
                        appointments={appointments}
                        selectedId={selected?.id ?? null}
                        onSelect={select}
                        filter={filter}
                        onFilterChange={setFilter}
                        nowMinute={isToday ? nowMinute : null}
                    />
                    <div className="md:hidden">
                        <ChairTools day={day} tools={tools} />
                    </div>
                    <div className="hidden md:block xl:hidden">{summary}</div>
                </div>

                <div className="hidden md:flex flex-col min-w-0 md:sticky md:top-22 md:max-h-[calc(100dvh-4.5rem-2rem)]">{pane}</div>

                <aside className="hidden xl:block min-w-0 xl:sticky xl:top-22 xl:max-h-[calc(100dvh-4.5rem-2rem)] xl:overflow-y-auto custom-scrollbar">{summary}</aside>
            </main>

            <Sheet
                isOpen={sheetOpen}
                onClose={() => {
                    setSheetOpen(false);
                    setCheckoutId(null);
                }}
                side="bottom"
                title={checkoutAppointment ? `Rozliczenie ${minuteToHHMM(checkoutAppointment.startMinute)}` : selected ? `Wizyta ${minuteToHHMM(selected.startMinute)}` : "Wizyta"}
                bodyClassName="p-0"
            >
                <div className="max-h-[80dvh] flex flex-col">{pane}</div>
            </Sheet>

            <ChangeServicesModal reservationId={changeServicesId} onClose={() => setChangeServicesId(null)} onChanged={afterAction} />

            <RunningLateDialog isOpen={tools.lateOpen} onClose={tools.closeLate} barberArg={tools.barberArg} onDone={afterAction} />

            {selected && selectedDetails && (
                <ClientCutProfileEditSheet
                    isOpen={formula.open}
                    clientName={selected.client.fullName}
                    profile={selectedDetails.cutProfile}
                    retryDraft={formula.retry}
                    onClose={() => setFormula({ open: false, retry: null })}
                    onSave={saveFormula}
                />
            )}

            <ConfirmDestructive
                isOpen={noShowTarget !== null}
                onClose={() => setNoShowTarget(null)}
                onConfirm={confirmNoShow}
                title="Klient nie przyszedł?"
                description={
                    noShowTarget
                        ? `${noShowTarget.client.fullName} (${minuteToHHMM(noShowTarget.startMinute)}). Klient ma teraz ${noShowTarget.client.noShowCount} ${noShowTarget.client.noShowCount === 1 ? "ostrzeżenie" : "ostrzeżeń"}; nieobecność doda kolejne, a po przekroczeniu limitu konto zablokuje się automatycznie. Przez 30 min możesz to cofnąć.`
                        : ""
                }
                confirmButtonText="Tak, nie przyszedł"
                isDestructive
            />
        </>
    );
}

/** Telefon: przyklejona karta klienta w fotelu / następnego z główną akcją. */
function MobileNowCard({
    appointment: a,
    canOperate,
    onOpen,
    onStart,
    onCheckout,
    onQuickFinish,
    isPending,
}: {
    appointment: ChairDayAppointment;
    canOperate: boolean;
    onOpen: () => void;
    onStart: (id: string) => void;
    onCheckout: (id: string) => void;
    onQuickFinish: (id: string) => void;
    isPending: boolean;
}) {
    return (
        <div className={`md:hidden sticky top-19 z-20 ${CARD} p-3 space-y-3 shadow-xl`}>
            <button type="button" onClick={onOpen} className={`w-full flex items-center gap-3 text-left rounded-xl ${FOCUS_RING}`}>
                <Avatar seed={a.client.id} src={a.client.avatarUrl} name={a.client.fullName} size="lg" />
                <span className="min-w-0 flex-1">
                    <span className="block text-xs text-on-surface-variant">{a.status === "IN_PROGRESS" ? "W fotelu" : "Następny"}</span>
                    <span className="block font-headline font-bold truncate">{a.client.fullName}</span>
                    <span className="block text-sm text-on-surface-variant tabular-nums truncate">
                        {minuteToHHMM(a.startMinute)}–{minuteToHHMM(a.endMinute)} · {a.services.map((s) => s.name).join(", ")}
                    </span>
                </span>
                <ChevronRight className="w-5 h-5 text-on-surface-variant shrink-0" aria-hidden />
            </button>
            {canOperate && (
                <div className="grid grid-cols-2 gap-2">
                    {a.status === "IN_PROGRESS" && canQuickFinish(a) ? (
                        <>
                            <button type="button" className={BTN_PRIMARY} onClick={() => onQuickFinish(a.id)} disabled={isPending}>
                                <CheckCircle2 className="w-5 h-5" aria-hidden /> Zakończ
                            </button>
                            <button type="button" className={BTN_SECONDARY} onClick={() => onCheckout(a.id)} disabled={isPending}>
                                <Coins className="w-5 h-5 text-primary" aria-hidden /> Napiwek
                            </button>
                        </>
                    ) : a.status === "IN_PROGRESS" ? (
                        <button type="button" className={`${BTN_PRIMARY} col-span-2`} onClick={() => onCheckout(a.id)} disabled={isPending}>
                            <Receipt className="w-5 h-5" aria-hidden /> Rozlicz
                        </button>
                    ) : (
                        <>
                            <button type="button" className={BTN_PRIMARY} onClick={() => onStart(a.id)} disabled={isPending}>
                                <Play className="w-5 h-5" aria-hidden /> Zacznij
                            </button>
                            <button type="button" className={BTN_SECONDARY} onClick={onOpen}>
                                Szczegóły
                            </button>
                        </>
                    )}
                </div>
            )}
        </div>
    );
}
