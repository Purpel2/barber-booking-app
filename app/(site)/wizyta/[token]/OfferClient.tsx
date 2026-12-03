"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { CalendarClock, CheckCircle2, Info, Loader2, XCircle } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import type { OfferState } from "@/lib/reservations/change-offer";
import { cancelByOfferAction, getOfferSlotsAction, getOfferViewAction, rescheduleByOfferAction, type OfferView } from "../actions";
import { btnDanger } from "@/lib/ui/buttons";

const todayKey = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

const btn = "min-h-11 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background";
const field = "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-sm rounded-xl px-3 outline-none";

/** Stan zamknięty: link nieaktywny — wyłącznie informacja o aktualnym terminie. */
function ClosedNotice({ state, view }: { state: OfferState; view: OfferView }) {
    const text =
        state.kind === "UPDATED_BY_SALON"
            ? view.current.cancelled
                ? "Wizyta została odwołana."
                : state.bySalon
                    ? `Wizyta została już zaktualizowana przez recepcję salonu – aktualny termin to ${view.current.label} (${view.current.barberName}).`
                    : `Wizyta została już zmieniona – aktualny termin to ${view.current.label} (${view.current.barberName}).`
            : state.kind === "USED"
                ? state.resolution === "CANCELLED"
                    ? "Wizyta została odwołana przez Ciebie. Zwrot (jeśli płatność była online) jest w drodze."
                    : `Termin został już zmieniony – aktualny termin to ${view.current.label} (${view.current.barberName}).`
                : `Termin wizyty już minął – ten link jest nieaktywny.`;
    return (
        <section role="status" data-testid="offer-closed" className="rounded-2xl border border-surface-container-high bg-surface-container p-5 space-y-3">
            <p className="flex items-start gap-2 text-sm text-on-surface">
                <Info className="w-5 h-5 text-primary shrink-0" aria-hidden />
                {text}
            </p>
            <p className="text-xs text-on-surface-variant">Zmiana terminu i zwrot przez ten link nie są już dostępne. W razie pytań zadzwoń do salonu.</p>
            <Link href="/profile/appointments" className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                Moje wizyty
            </Link>
        </section>
    );
}

/**
 * Komponent OfferClient renderuje interaktywny interfejs umożliwiający użytkownikowi zarządzanie wizytą w salonie poprzez link z tokenem. 
 * Użytkownik może wybrać nowy termin wizyty, odwołać wizytę lub zobaczyć aktualny status wizyty. Komponent obsługuje różne stany wizyty, w tym zamknięte,
 * zaktualizowane przez salon oraz zakończone wizyty, i odpowiednio dostosowuje interfejs użytkownika. W przypadku konfliktów lub błędów, komponent informuje użytkownika i umożliwia odświeżenie danych.
 * @param token Unikalny token identyfikujący wizytę, używany do autoryzacji działań użytkownika.
 * @param initial Początkowy widok wizyty, zawierający informacje o aktualnym terminie, dostępnych barberach i usługach.
 * @returns Element JSX renderujący interaktywny interfejs zarządzania wizytą.
 */
export function OfferClient({ token, initial }: { token: string; initial: OfferView }) {
    const [view, setView] = useState(initial);
    const [mode, setMode] = useState<"choose" | "reschedule" | "cancel" | "done">("choose");
    const [doneMessage, setDoneMessage] = useState("");
    const [barberId, setBarberId] = useState(initial.defaultBarberId);
    const [date, setDate] = useState(todayKey());
    const [time, setTime] = useState<string | null>(null);
    const [slots, setSlots] = useState<{ key: string; slots: string[]; reason: string | null } | null>(null);
    const [isPending, startTransition] = useTransition();

    const slotKey = `${barberId}|${date}`;
    useEffect(() => {
        if (mode !== "reschedule") return;
        let alive = true;
        getOfferSlotsAction(token, barberId, date).then((res) => {
            if (!alive) return;
            setSlots({ key: slotKey, slots: "error" in res ? [] : res.slots, reason: "error" in res ? res.error : res.reason });
        });
        return () => {
            alive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [slotKey, mode, token]);
    const loadingSlots = mode === "reschedule" && slots?.key !== slotKey;

    const refreshAfterConflict = async () => {
        const fresh = await getOfferViewAction(token);
        if (fresh) setView(fresh);
        setMode("choose");
    };

    const submitReschedule = () => {
        if (!time) return;
        startTransition(async () => {
            const res = await rescheduleByOfferAction(token, { barberId, date, time });
            if (res.success) {
                setDoneMessage(res.message);
                setMode("done");
            } else if (res.state) {
                await refreshAfterConflict();
            } else notify.error(res.message);
        });
    };

    const submitCancel = () =>
        startTransition(async () => {
            const res = await cancelByOfferAction(token);
            if (res.success) {
                setDoneMessage(res.message);
                setMode("done");
            } else if (res.state) {
                await refreshAfterConflict();
            } else notify.error(res.message);
        });

    return (
        <div className="space-y-6">
            <header className="space-y-2">
                <span className="font-label text-xs tracking-[0.2em] uppercase text-primary font-bold">Zmiana w grafiku salonu</span>
                <h1 className="font-headline text-3xl font-black tracking-tight">Twoja wizyta</h1>
                <p className="text-sm text-on-surface-variant">{view.services.join(", ")}</p>
            </header>

            {mode === "done" ? (
                <section role="status" data-testid="offer-done" className="rounded-2xl border border-success-border bg-success-bg p-5 space-y-3">
                    <p className="flex items-start gap-2 text-sm font-bold text-success-fg">
                        <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden /> {doneMessage}
                    </p>
                    <Link href="/profile/appointments" className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                        Moje wizyty
                    </Link>
                </section>
            ) : view.state.kind !== "OPEN" ? (
                <ClosedNotice state={view.state} view={view} />
            ) : (
                <>
                    <section className="rounded-2xl border border-warning-border bg-warning-bg p-5 space-y-1">
                        <p className="text-sm font-bold text-warning-fg">{view.reason}</p>
                        <p className="text-sm text-on-surface">
                            Obecny termin: <strong>{view.current.label}</strong> · {view.current.barberName}
                        </p>
                        <p className="text-xs text-on-surface-variant">Zmiana terminu i odwołanie są bez opłat i bez ostrzeżeń.</p>
                    </section>

                    {mode === "choose" && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <button type="button" onClick={() => setMode("reschedule")} className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}>
                                <CalendarClock className="w-4 h-4" aria-hidden /> Wybierz nowy termin
                            </button>
                            <button type="button" onClick={() => setMode("cancel")} className={btnDanger("lg")}>
                                <XCircle className="w-4 h-4" aria-hidden /> {view.paidOnline ? "Odwołaj ze zwrotem" : "Odwołaj wizytę"}
                            </button>
                        </div>
                    )}

                    {mode === "reschedule" && (
                        <section className="rounded-2xl border border-surface-container-high bg-surface-container p-5 space-y-4" aria-label="Nowy termin">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <label className="text-xs font-bold text-on-surface">
                                    Barber
                                    <select value={barberId} onChange={(e) => { setBarberId(e.target.value); setTime(null); }} className={`${field} mt-1`}>
                                        {view.barbers.map((b) => (
                                            <option key={b.id} value={b.id}>
                                                {b.name}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <label className="text-xs font-bold text-on-surface">
                                    Dzień
                                    <input type="date" min={todayKey()} value={date} onChange={(e) => { setDate(e.target.value); setTime(null); }} className={`${field} mt-1`} />
                                </label>
                            </div>
                            {loadingSlots ? (
                                <p className="text-sm text-on-surface-variant inline-flex items-center gap-2">
                                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Sprawdzam wolne godziny…
                                </p>
                            ) : slots && slots.slots.length === 0 ? (
                                <p className="text-sm text-on-surface-variant">{slots.reason ?? "Brak wolnych godzin w tym dniu."}</p>
                            ) : (
                                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2" role="radiogroup" aria-label="Wolne godziny" data-testid="offer-slots">
                                    {slots?.slots.map((t) => (
                                        <button
                                            key={t}
                                            type="button"
                                            role="radio"
                                            aria-checked={time === t}
                                            onClick={() => setTime(t)}
                                            className={`min-h-11 rounded-xl text-sm font-bold tabular-nums border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${time === t ? "bg-primary text-on-primary border-primary" : "bg-surface-input border-surface-container-high text-on-surface hover:border-primary"
                                                }`}
                                        >
                                            {t}
                                        </button>
                                    ))}
                                </div>
                            )}
                            <div className="flex flex-wrap justify-end gap-2">
                                <button type="button" onClick={() => setMode("choose")} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                                    Wróć
                                </button>
                                <button type="button" disabled={!time || isPending} onClick={submitReschedule} className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}>
                                    {isPending ? "Zapisuję…" : time ? `Zmień na ${time}` : "Wybierz godzinę"}
                                </button>
                            </div>
                        </section>
                    )}

                    {mode === "cancel" && (
                        <section className="rounded-2xl border border-surface-container-high bg-surface-container p-5 space-y-3" aria-label="Odwołanie wizyty">
                            <p className="text-sm text-on-surface">
                                {view.paidOnline ? "Odwołamy wizytę i zwrócimy całą płatność online (5–10 dni roboczych)." : "Odwołamy wizytę bez żadnych opłat."}
                            </p>
                            <div className="flex flex-wrap justify-end gap-2">
                                <button type="button" onClick={() => setMode("choose")} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                                    Wróć
                                </button>
                                <button type="button" disabled={isPending} onClick={submitCancel} className={btnDanger("lg")}>
                                    {isPending ? "Odwołuję…" : "Potwierdź odwołanie"}
                                </button>
                            </div>
                        </section>
                    )}
                </>
            )}
        </div>
    );
}
