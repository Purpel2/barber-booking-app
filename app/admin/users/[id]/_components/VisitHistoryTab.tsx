"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarCog, Clock, NotebookPen } from "lucide-react";
import { ReservationDetailSheet } from "@/app/admin/reservations/_components/ReservationDetailSheet";
import { Avatar } from "@/lib/ui/Avatar";
import { formatPLN } from "@/lib/format";
import type { UserProfile360Data } from "../../actions";
import { PAYMENT_LABEL, RESERVATION_STATUS, card, fmtLongDate, fmtTime } from "./format";

type Filter = "all" | "upcoming" | "completed" | "missed";

/**
 * Historia wizyt z notatkami barbera (Reservation.internalNotes).
 * Nadchodzące wizyty otwierają AppointmentSheet (odwołanie ze zwrotem, przeniesienie w kalendarzu).
 */
export function VisitHistoryTab({ reservations }: { reservations: UserProfile360Data["reservations"] }) {
    const router = useRouter();
    const [filter, setFilter] = useState<Filter>("all");
    const [openId, setOpenId] = useState<string | null>(null);
    const [nowMs] = useState(() => Date.now());
    const isUpcoming = (r: UserProfile360Data["reservations"][number]) =>
        (r.status === "CONFIRMED" || r.status === "PENDING" || r.status === "PENDING_PAYMENT") && new Date(r.startTime).getTime() > nowMs - 3_600_000;
    const counts = useMemo(
        () => ({
            all: reservations.length,
            upcoming: reservations.filter((r) => r.status === "CONFIRMED" || r.status === "PENDING").length,
            completed: reservations.filter((r) => r.status === "COMPLETED").length,
            missed: reservations.filter((r) => r.status === "CANCELLED" || r.status === "NO_SHOW").length,
        }),
        [reservations]
    );
    const visible = reservations.filter((r) =>
        filter === "all" ? true : filter === "upcoming" ? r.status === "CONFIRMED" || r.status === "PENDING" : filter === "completed" ? r.status === "COMPLETED" : r.status === "CANCELLED" || r.status === "NO_SHOW"
    );
    const chips: [Filter, string][] = [["all", "Wszystkie"], ["upcoming", "Nadchodzące"], ["completed", "Zakończone"], ["missed", "Anulowane / nieobecności"]];

    return (
        <section className="space-y-3">
            <div role="group" aria-label="Filtr wizyt" className="flex flex-wrap gap-2">
                {chips.map(([id, label]) => (
                    <button
                        key={id}
                        type="button"
                        aria-pressed={filter === id}
                        onClick={() => setFilter(id)}
                        className={`min-h-11 px-3 rounded-xl text-xs font-bold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${filter === id ? "bg-primary text-on-primary border-primary" : "bg-surface-container border-surface-container-high text-on-surface-variant"
                            }`}
                    >
                        {label} ({counts[id]})
                    </button>
                ))}
            </div>
            {visible.length === 0 ? (
                <div className={`${card} text-center py-10`}>
                    <Clock className="w-8 h-8 mx-auto text-on-surface-variant" aria-hidden />
                    <p className="text-xs text-on-surface-variant mt-2">Brak wizyt w tym widoku.</p>
                </div>
            ) : (
                <ol className="space-y-2">
                    {visible.map((r) => {
                        const st = RESERVATION_STATUS[r.status] ?? { label: r.status, tone: "bg-surface-container-high text-on-surface border-surface-container-high" };
                        return (
                            <li key={r.id} className={`${card} flex flex-col md:flex-row md:items-start gap-3 ${r.status === "CANCELLED" ? "opacity-75" : ""}`}>
                                <div className="flex items-start gap-3 md:w-64 shrink-0">
                                    <Avatar src={r.barber.imageUrl} name={r.barber.name} size="md" shape="rounded" />
                                    <div className="min-w-0">
                                        <p className="text-xs font-bold text-on-surface capitalize">{fmtLongDate(r.startTime)}</p>
                                        <p className="text-xs tabular-nums text-primary">{fmtTime(r.startTime)}–{fmtTime(r.endTime)}</p>
                                        <p className="text-xs text-on-surface-variant truncate">{r.barber.name}</p>
                                    </div>
                                </div>
                                <div className="flex-1 min-w-0 space-y-1.5">
                                    <p className="text-xs text-on-surface">{r.services.map((s) => `${s.name} (${s.duration} min)`).join(" + ")}</p>
                                    {r.internalNotes && (
                                        <p className="text-xs text-on-surface rounded-xl border border-surface-container-high bg-surface-container-low p-2 flex items-start gap-1.5 wrap-break-word">
                                            <NotebookPen className="w-4 h-4 text-primary shrink-0" aria-hidden />
                                            <span><span className="font-bold">Notatka techniczna:</span> {r.internalNotes}</span>
                                        </p>
                                    )}
                                    {r.cancellationReason && <p className="text-xs text-danger-fg wrap-break-word">Powód anulowania: {r.cancellationReason}</p>}
                                </div>
                                <div className="flex md:flex-col items-center md:items-end justify-between gap-1.5 shrink-0">
                                    <p className="text-sm font-bold text-on-surface">{formatPLN(r.totalPrice)}</p>
                                    <span className={`px-2 py-0.5 rounded-xl text-xs font-bold border ${st.tone}`}>{st.label}</span>
                                    <p className="text-xs text-on-surface-variant">{PAYMENT_LABEL[r.paymentMethod] ?? r.paymentMethod} · {r.paymentStatus === "PAID" ? "opłacona" : "do zapłaty"}</p>
                                    {isUpcoming(r) && (
                                        <button
                                            type="button"
                                            onClick={() => setOpenId(r.id)}
                                            className="min-h-11 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 bg-surface-input border border-surface-container-high text-on-surface hover:border-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        >
                                            <CalendarCog className="w-4 h-4 text-primary" aria-hidden /> Odwołaj / przenieś
                                        </button>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ol>
            )}
            <ReservationDetailSheet reservationId={openId} onClose={() => setOpenId(null)} onChanged={() => router.refresh()} />
        </section>
    );
}
