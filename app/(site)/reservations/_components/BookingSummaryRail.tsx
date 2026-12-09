"use client";

import { CalendarClock, Check, Scissors, UserRound } from "lucide-react";

/**
 * Przyklejony panel podsumowania rezerwacji (od lg).
 * Pokazuje stan kroków i prowadzi do brakującego kroku albo do potwierdzenia rezerwacji.
 */
export function BookingSummaryRail({
    services,
    barberName,
    isAnyBarber,
    dateLabel,
    time,
    durationMin,
    priceLabel,
    vipNote = null,
    policy,
    onContinue,
    onPickTime,
    onMissingStep,
}: {
    services: { id: string; name: string }[];
    barberName: string | null;
    isAnyBarber: boolean;
    dateLabel: string | null;
    time: string | null;
    durationMin: number;
    priceLabel: string | null;
    /** Usługa pokryta z pakietu VIP (przed potwierdzeniem przez serwer to szacunek). */
    vipNote?: string | null;
    policy: string | null;
    onContinue: () => void;
    onPickTime: () => void;
    onMissingStep?: () => void;
}) {
    const ready = services.length > 0 && Boolean(barberName) && Boolean(time);
    const row = "flex items-start gap-3 py-3 border-b border-surface-container-highest/40 last:border-0";
    const done = (ok: boolean) =>
        ok ? <Check className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-label="gotowe" /> : <span className="w-4 h-4 shrink-0 mt-0.5 rounded-full border border-outline-variant/60" aria-hidden />;

    return (
        <aside aria-label="Podsumowanie rezerwacji" className="hidden lg:block sticky top-24 self-start">
            <div className="bg-background rounded-2xl p-5 border border-surface-container-highest/50 shadow-xl">
                <p className="text-xs uppercase tracking-widest text-primary mb-2">Twoja rezerwacja</p>
                <ul className="text-sm">
                    <li className={row}>
                        {done(services.length > 0)}
                        <div className="min-w-0">
                            <p className="flex items-center gap-1.5 text-on-surface-variant text-xs">
                                <Scissors className="w-3.5 h-3.5" aria-hidden /> Usługi
                            </p>
                            {services.length > 0 ? (
                                <p className="text-on-surface font-semibold break-words">{services.map((s) => s.name).join(" + ")}</p>
                            ) : (
                                <p className="text-on-surface-variant">Wybierz co najmniej jedną usługę</p>
                            )}
                            {durationMin > 0 && <p className="text-xs text-on-surface-variant tabular-nums">{durationMin} min</p>}
                        </div>
                    </li>
                    <li className={row}>
                        {done(Boolean(barberName))}
                        <div className="min-w-0">
                            <p className="flex items-center gap-1.5 text-on-surface-variant text-xs">
                                <UserRound className="w-3.5 h-3.5" aria-hidden /> Barber
                            </p>
                            <p className="text-on-surface font-semibold">{barberName ?? "Nie wybrano"}</p>
                            {isAnyBarber && <p className="text-xs text-on-surface-variant">Przydzielimy wolnego specjalistę</p>}
                        </div>
                    </li>
                    <li className={row}>
                        {done(Boolean(time))}
                        <div className="min-w-0">
                            <p className="flex items-center gap-1.5 text-on-surface-variant text-xs">
                                <CalendarClock className="w-3.5 h-3.5" aria-hidden /> Termin
                            </p>
                            <p className="text-on-surface font-semibold first-letter:uppercase">
                                {time && dateLabel ? `${dateLabel}, ${time}` : dateLabel ? `${dateLabel}, wybierz godzinę` : "Wybierz dzień i godzinę"}
                            </p>
                        </div>
                    </li>
                </ul>
                {priceLabel && (
                    <div className="flex items-baseline justify-between pt-3 mt-1 border-t border-primary/20">
                        <span className="text-xs text-on-surface-variant">Do zapłaty</span>
                        <span className="text-xl font-black text-primary tabular-nums">{priceLabel}</span>
                    </div>
                )}
                {vipNote && <p className="text-xs font-semibold text-primary mt-1.5">{vipNote}</p>}
                <button
                    type="button"
                    onClick={ready ? onContinue : onMissingStep ?? onPickTime}
                    className="inline-flex mt-4 w-full min-h-12 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-bold text-sm tracking-wide cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background transition-colors items-center justify-center"
                >
                    {ready
                        ? "Przejdź do potwierdzenia"
                        : services.length === 0
                          ? "Wybierz usługę"
                          : !barberName
                            ? "Wybierz barbera"
                            : dateLabel
                              ? "Wybierz godzinę"
                              : "Wybierz termin"}
                </button>
                {policy && <p className="mt-3 text-xs text-on-surface-variant">{policy}</p>}
            </div>
        </aside>
    );
}
