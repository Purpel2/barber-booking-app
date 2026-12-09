"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Bell, CalendarClock, Clock, Sparkles, X } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import type { WaitlistEntry } from "@/lib/waitlist";
import { offerBookingPath } from "@/lib/waitlist-rules";
import { leaveWaitlistAction, skipWaitlistOfferAction } from "@/app/(site)/reservations/actions";

interface WaitlistBannerProps {
    initialOffers: WaitlistEntry[];
    waitingEntries?: WaitlistEntry[];
}

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background";
const dayLabel = (date: string) =>
    new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${date}T12:00:00Z`));
const RANGE: Record<string, string> = { ALL_DAY: "cały dzień", MORNING: "rano (do 12:00)", AFTERNOON: "po południu (od 12:00)" };

/**
 * Kolejka w profilu: oferty zwolnionych terminów („kto pierwszy, ten lepszy” – link do gotowej rezerwacji)
 * i lista dni, na które klient czeka (z możliwością wypisania się).
 */
export default function WaitlistBanner({ initialOffers, waitingEntries = [] }: WaitlistBannerProps) {
    const [offers, setOffers] = useState<WaitlistEntry[]>(initialOffers);
    const [waiting, setWaiting] = useState<WaitlistEntry[]>(waitingEntries);
    const [isPending, startTransition] = useTransition();

    if (offers.length === 0 && waiting.length === 0) return null;

    const skip = (id: string) =>
        startTransition(async () => {
            const res = await skipWaitlistOfferAction(id);
            if (res.error) return void notify.error(res.error);
            const entry = offers.find((o) => o.id === id);
            setOffers((prev) => prev.filter((o) => o.id !== id));
            if (entry) setWaiting((prev) => [...prev, { ...entry, status: "WAITING", offeredSlot: undefined }]);
            notify.success("Zostajesz w kolejce na inne terminy tego dnia.");
        });

    const leave = (id: string) =>
        startTransition(async () => {
            const res = await leaveWaitlistAction(id);
            if (res.error) return void notify.error(res.error);
            setWaiting((prev) => prev.filter((w) => w.id !== id));
            notify.success("Wypisano z kolejki.");
        });

    return (
        <div className="space-y-3 mb-6" data-testid="waitlist-banner">
            {offers.map((offer) => {
                const slot = offer.offeredSlot;
                if (!slot) return null;
                const href = slot.bookingPath ?? offerBookingPath(offer.id, { barberId: slot.barberId ?? offer.barberId, date: slot.date, time: slot.time }, offer.serviceIds);
                return (
                    <section key={offer.id} className="rounded-2xl border-2 border-primary/60 bg-linear-to-r from-primary/15 via-surface-container to-surface-container p-5 sm:p-6" aria-label="Zwolniony termin z kolejki">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="flex items-start gap-4 min-w-0">
                                <span className="p-3 rounded-2xl bg-primary text-on-primary shrink-0" aria-hidden>
                                    <Sparkles className="w-6 h-6" />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-xs font-bold uppercase tracking-wider text-primary">Zwolnił się termin z Twojej kolejki</p>
                                    <h3 className="font-headline font-black text-lg sm:text-xl text-on-surface mt-1 first-letter:uppercase">
                                        {dayLabel(slot.date)}, {slot.time}
                                    </h3>
                                    <p className="text-sm text-on-surface-variant mt-0.5">
                                        {slot.barberName ?? offer.barberName} · {offer.serviceNames.join(", ")}
                                    </p>
                                    <p className="text-xs text-on-surface-variant mt-2 max-w-xl">
                                        Ten termin dostały naraz wszystkie osoby z kolejki – rezerwuje ten, kto pierwszy potwierdzi.
                                    </p>
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => skip(offer.id)}
                                    className={`min-h-11 px-4 rounded-xl text-xs font-bold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${FOCUS}`}
                                >
                                    <X className="w-4 h-4" aria-hidden /> Nie pasuje mi
                                </button>
                                <Link href={href} className={`min-h-11 px-5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-sm font-bold inline-flex items-center gap-2 ${FOCUS} transition-colors`} data-testid="waitlist-book">
                                    <CalendarClock className="w-4 h-4" aria-hidden /> Zarezerwuj ten termin
                                </Link>
                            </div>
                        </div>
                    </section>
                );
            })}

            {waiting.length > 0 && (
                <section className="rounded-2xl border border-surface-container-high bg-surface-container p-4 space-y-2" aria-label="Kolejka oczekujących">
                    <p className="text-xs font-bold text-on-surface flex items-center gap-2">
                        <Bell className="w-4 h-4 text-primary" aria-hidden /> Czekasz w kolejce – damy znać e-mailem i w aplikacji, gdy zwolni się termin
                    </p>
                    <ul className="divide-y divide-surface-container-high/70">
                        {waiting.map((w) => (
                            <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                                <span className="min-w-0">
                                    <span className="font-semibold text-on-surface first-letter:uppercase">{dayLabel(w.targetDate)}</span>
                                    <span className="text-on-surface-variant">
                                        {" "}
                                        · {w.barberId === "any" ? "dowolny barber" : w.barberName} · <Clock className="inline w-3.5 h-3.5 -mt-0.5" aria-hidden /> {RANGE[w.preferredTimeRange] ?? "cały dzień"}
                                    </span>
                                </span>
                                <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => leave(w.id)}
                                    className={`min-h-11 px-3 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high cursor-pointer disabled:opacity-50 ${FOCUS}`}
                                >
                                    Wypisz się
                                </button>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    );
}
