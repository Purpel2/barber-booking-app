"use client";

import { useEffect, useState, useTransition } from "react";
import { CalendarPlus, ChevronRight, Loader2 } from "lucide-react";
import { Modal } from "@/lib/ui/Modal";
import { notify } from "@/lib/ui/notify";
import { REBOOK_ANY_BARBER, type RebookSlot } from "@/lib/clients/rebook-slots";
import { bookClientRebookAction, getClientRebookOptionsAction, type RebookOptions } from "../rebook-actions";

const dayFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", weekday: "short", day: "numeric", month: "short" });
const dateFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "numeric", month: "long" });
const shortFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "numeric", month: "short" });
const fmtDay = (k: string) => dayFmt.format(new Date(`${k}T12:00:00Z`));
const fmtShort = (k: string) => shortFmt.format(new Date(`${k}T12:00:00Z`));

/**
 * Okno „Umów ponownie”: te same usługi co ostatnio, termin według rytmu wizyt klienta,
 * 14 dni naraz, „Dowolny barber” i przesuwanie okna („Wcześniej” / „Kolejne dni”).
 */
export function RebookClientModal({ userId, onClose, onBooked }: { userId: string | null; onClose: () => void; onBooked?: (userId: string, startIso: string) => void }) {
    const [options, setOptions] = useState<RebookOptions | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [query, setQuery] = useState<{ barberId?: string; fromDate?: string }>({});
    const [picked, setPicked] = useState<{ date: string; slot: RebookSlot } | null>(null);
    const [loading, startLoading] = useTransition();
    const [saving, startSaving] = useTransition();

    useEffect(() => {
        if (!userId) return;
        let cancelled = false;
        startLoading(async () => {
            const res = await getClientRebookOptionsAction({ userId, ...query });
            if (cancelled) return;
            if ("error" in res) {
                setError(res.error);
                setOptions(null);
            } else {
                setError(null);
                setOptions(res.options);
            }
            setPicked(null);
        });
        return () => {
            cancelled = true;
        };
    }, [userId, query]);

    const close = () => {
        setOptions(null);
        setError(null);
        setQuery({});
        setPicked(null);
        onClose();
    };

    const book = () => {
        if (!options || !picked) return;
        startSaving(async () => {
            const res = await bookClientRebookAction({
                userId: options.userId,
                barberId: picked.slot.barberId,
                serviceIds: options.serviceIds,
                date: picked.date,
                time: picked.slot.time,
            });
            if (res.error) return void notify.error(res.error);
            notify.success(`Umówiono ${options.clientName}: ${picked.date} ${picked.slot.time} (${picked.slot.barberName}).`);
            if (res.startIso) onBooked?.(options.userId, res.startIso);
            close();
        });
    };

    const isAny = options?.barberId === REBOOK_ANY_BARBER;
    const navBtn = "min-h-11 px-3 rounded-xl text-xs font-bold border border-surface-container-high text-on-surface hover:bg-surface-container-high cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

    return (
        <Modal
            isOpen={Boolean(userId)}
            onClose={close}
            title={options ? `Umów ponownie: ${options.clientName}` : "Umów ponownie"}
            icon={<CalendarPlus className="w-5 h-5 text-primary" />}
            size="lg"
            footer={
                <div className="flex justify-end gap-2 w-full">
                    <button type="button" onClick={close} className="min-h-11 px-4 rounded-xl text-xs bg-surface-input border border-surface-container-high text-on-surface-variant cursor-pointer">Anuluj</button>
                    <button type="button" onClick={book} disabled={!picked || saving} className="inline-flex min-h-11 px-4 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary disabled:opacity-50 cursor-pointer transition-colors items-center justify-center">
                        {saving ? "Rezerwuję…" : picked ? `Umów ${picked.date} ${picked.slot.time}${isAny ? ` · ${picked.slot.barberName}` : ""}` : "Wybierz termin"}
                    </button>
                </div>
            }
        >
            {error ? (
                <p className="text-xs text-danger-fg rounded-xl border border-danger-border bg-danger-bg p-3">{error}</p>
            ) : !options ? (
                <div className="flex items-center justify-center py-10 text-on-surface-variant text-xs gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Szukam terminów…</div>
            ) : (
                <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="rounded-xl border border-surface-container-high bg-surface-container-low p-3">
                            <p className="text-on-surface-variant">Usługi ({options.durationMinutes} min)</p>
                            <p className="font-bold text-on-surface">{options.serviceNames.join(", ")}</p>
                        </div>
                        <label className="rounded-xl border border-surface-container-high bg-surface-container-low p-3 block">
                            <span className="text-on-surface-variant block">Barber</span>
                            <select
                                value={options.barberId}
                                onChange={(e) => setQuery((q) => ({ ...q, barberId: e.target.value }))}
                                className="mt-1 w-full min-h-11 bg-surface-input border border-surface-container-high rounded-xl px-2 text-on-surface outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                <option value={REBOOK_ANY_BARBER}>Dowolny barber (najwięcej terminów)</option>
                                {options.barbers.map((b) => (
                                    <option key={b.id} value={b.id}>
                                        {b.name}
                                        {b.id === options.lastBarberId ? " (ostatnio)" : ""}
                                    </option>
                                ))}
                            </select>
                        </label>
                    </div>
                    <p className="text-xs text-on-surface-variant">
                        {options.lastVisitAt ? `Ostatnia wizyta ${dateFmt.format(new Date(options.lastVisitAt))}` : ""}
                        {options.usualGapDays ? ` · zwykle co ${options.usualGapDays} dni` : " · brak rytmu wizyt, przyjęto 4 tygodnie"}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-on-surface tabular-nums" aria-live="polite">
                            {fmtShort(options.fromDate)} – {fmtShort(options.toDate)}
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {options.fromDate > options.earliestDate && (
                                <button type="button" className={navBtn} disabled={loading} onClick={() => setQuery((q) => ({ ...q, fromDate: options.earliestDate }))}>
                                    Od jutra
                                </button>
                            )}
                            <button type="button" className={navBtn} disabled={loading} onClick={() => setQuery((q) => ({ ...q, fromDate: options.nextFromDate }))}>
                                Kolejne dni <ChevronRight className="w-4 h-4" aria-hidden />
                            </button>
                        </div>
                    </div>
                    {loading ? (
                        <div className="flex items-center gap-2 text-xs text-on-surface-variant"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Aktualizuję…</div>
                    ) : options.days.length === 0 ? (
                        <p className="text-xs text-on-surface-variant">
                            Brak wolnych terminów w tym okresie{isAny ? "" : " u tego barbera"}. Wybierz „Dowolny barber” albo „Kolejne dni”.
                        </p>
                    ) : (
                        <div className="space-y-3" data-testid="rebook-days">
                            {options.days.map((d) => (
                                <div key={d.date}>
                                    <p className="text-xs font-bold text-on-surface mb-1.5 first-letter:uppercase">{fmtDay(d.date)}</p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {d.slots.map((s) => {
                                            const active = picked?.date === d.date && picked.slot.time === s.time;
                                            return (
                                                <button
                                                    key={s.time}
                                                    type="button"
                                                    aria-pressed={active}
                                                    aria-label={isAny ? `${s.time}, ${s.barberName}` : s.time}
                                                    title={isAny ? s.barberName : undefined}
                                                    onClick={() => setPicked({ date: d.date, slot: s })}
                                                    className={`min-h-11 min-w-16 px-3 rounded-xl text-xs font-bold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                                        active ? "bg-primary text-on-primary border-primary" : "bg-surface-input border-surface-container-high text-on-surface hover:border-primary"
                                                    }`}
                                                >
                                                    {s.time}
                                                    {isAny && <span className={`block text-xs font-normal ${active ? "text-on-primary" : "text-on-surface-variant"}`}>{s.barberName.split(" ")[0]}</span>}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </Modal>
    );
}
