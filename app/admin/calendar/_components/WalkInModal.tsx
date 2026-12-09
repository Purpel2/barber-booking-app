"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { AlertTriangle, Footprints, Loader2, RefreshCw, UserPlus, Zap } from "lucide-react";
import { Modal } from "@/lib/ui/Modal";
import { Avatar } from "@/lib/ui/Avatar";
import { Spinner } from "@/lib/ui/Spinner";
import { notify } from "@/lib/ui/notify";
import { formatPLN } from "@/lib/format";
import {
    createWalkInAction,
    findNextAvailableBarbersAction,
    getWalkInServicesAction,
    type WalkInAvailability,
    type WalkInCandidate,
    type WalkInServiceOption,
} from "../walk-in-actions";

interface WalkInModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess: (barberId: string) => void;
}

const LAST_SERVICES_KEY = "freshcut.walkin.lastServices";

function readLastServices(): string[] {
    try {
        const raw = window.localStorage.getItem(LAST_SERVICES_KEY);
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
    } catch {
        return [];
    }
}

function writeLastServices(ids: string[]) {
    try {
        window.localStorage.setItem(LAST_SERVICES_KEY, JSON.stringify(ids));
    } catch {
    }
}

function waitLabel(minutes: number): string {
    if (minutes <= 0) return "Teraz";
    if (minutes < 60) return `za ${minutes} min`;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? `za ${h} h ${m} min` : `za ${h} h`;
}

/**
 * Szybki walk-in: usługi → najbliższy wolny barber → jedno kliknięcie (lub Enter).
 * Ścieżka domyślna to 2 akcje: otwarcie (klawisz K) + Enter, bo ostatnio wybrane usługi
 * są zapamiętywane, a lista barberów liczy się automatycznie.
 */
export function WalkInModal({ isOpen, onClose, onSuccess }: WalkInModalProps) {
    const [services, setServices] = useState<WalkInServiceOption[]>([]);
    const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
    const [availability, setAvailability] = useState<WalkInAvailability | null>(null);
    const [isLoadingServices, setIsLoadingServices] = useState(true);
    const [isSearching, setIsSearching] = useState(false);
    const [name, setName] = useState("");
    const [phone, setPhone] = useState("");
    const [isPending, startTransition] = useTransition();
    const [overtimeTarget, setOvertimeTarget] = useState<WalkInCandidate | null>(null);
    const requestSeq = useRef(0);

    const search = useCallback(async (ids: string[]) => {
        const seq = ++requestSeq.current;
        if (ids.length === 0) {
            setAvailability(null);
            return;
        }
        setIsSearching(true);
        const res = await findNextAvailableBarbersAction(ids);
        if (seq !== requestSeq.current) return;
        setIsSearching(false);
        if (res.error || !res.data) {
            notify.error(res.error || "Nie udało się wyznaczyć wolnych barberów.");
            setAvailability(null);
            return;
        }
        setAvailability(res.data);
    }, []);

    useEffect(() => {
        let alive = true;
        getWalkInServicesAction()
            .then((list) => {
                if (!alive) return;
                setServices(list);
                const remembered = readLastServices().filter((id) => list.some((s) => s.id === id));
                const initial = remembered.length > 0 ? remembered : list[0] ? [list[0].id] : [];
                setSelectedServiceIds(initial);
                void search(initial);
            })
            .catch(() => alive && notify.error("Nie udało się pobrać listy usług."))
            .finally(() => alive && setIsLoadingServices(false));
        return () => {
            alive = false;
        };
    }, [search]);

    const toggleService = (id: string) => {
        const next = selectedServiceIds.includes(id)
            ? selectedServiceIds.filter((x) => x !== id)
            : [...selectedServiceIds, id];
        setSelectedServiceIds(next);
        setOvertimeTarget(null);
        void search(next);
    };

    const assign = useCallback(
        (barberId: string, time: string, extendShiftToFit = false) => {
            if (selectedServiceIds.length === 0 || isPending) return;
            startTransition(async () => {
                const res = await createWalkInAction({
                    barberId,
                    time,
                    serviceIds: selectedServiceIds,
                    name: name || undefined,
                    phone: phone || undefined,
                    extendShiftToFit,
                });
                if (res.error) {
                    setOvertimeTarget(null);
                    notify.error(res.error);
                    void search(selectedServiceIds);
                    return;
                }
                writeLastServices(selectedServiceIds);
                const barberName = availability?.candidates.find((c) => c.barberId === barberId)?.barberName;
                notify.success(`Walk-in zapisany: ${barberName ?? "barber"}, ${time}.`);
                onSuccess(barberId);
                onClose();
            });
        },
        [availability, isPending, name, onClose, onSuccess, phone, search, selectedServiceIds]
    );

    const best = availability?.candidates.find((c) => c.overtimeMinutes === 0);
    const pick = (c: WalkInCandidate) => (c.overtimeMinutes > 0 ? setOvertimeTarget(c) : assign(c.barberId, c.startTime));

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
            if (e.key !== "Enter" || tag === "textarea" || tag === "button") return;
            if (best) {
                e.preventDefault();
                assign(best.barberId, best.startTime);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [isOpen, best, assign]);

    return (
        <Modal guardUnsavedChanges
            isOpen={isOpen}
            onClose={onClose}
            title="Walk-in – najbliższy wolny barber"
            subtitle={availability ? `Dziś, teraz ${availability.nowTime}` : "Wybierz usługi"}
            icon={<Footprints className="w-5 h-5 text-primary" />}
            size="md"
            closeOnClickOutside={!isPending}
            closeOnEsc={!isPending}
        >
            <div className="flex flex-col gap-5">
                <section aria-labelledby="walkin-services">
                    <h3 id="walkin-services" className="text-xs font-semibold text-on-surface mb-2">
                        Usługi
                    </h3>
                    {isLoadingServices ? (
                        <Loader2 className="w-5 h-5 animate-spin text-primary" aria-label="Ładowanie usług" />
                    ) : (
                        <div className="flex flex-wrap gap-2">
                            {services.map((s) => {
                                const active = selectedServiceIds.includes(s.id);
                                return (
                                    <button
                                        key={s.id}
                                        type="button"
                                        onClick={() => toggleService(s.id)}
                                        aria-pressed={active}
                                        className={`min-h-11 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${active
                                                ? "bg-primary/15 border-primary text-primary"
                                                : "bg-surface-container-lowest border-surface-container-high text-on-surface-variant hover:text-on-surface"
                                            }`}
                                    >
                                        {s.name} · {s.duration} min
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </section>

                <section aria-labelledby="walkin-barbers" aria-busy={isSearching}>
                    <div className="flex items-center justify-between mb-2">
                        <h3 id="walkin-barbers" className="text-xs font-semibold text-on-surface">
                            Najbliższe wolne terminy
                        </h3>
                        <button
                            type="button"
                            onClick={() => void search(selectedServiceIds)}
                            disabled={isSearching || selectedServiceIds.length === 0}
                            aria-label="Odśwież dostępność barberów"
                            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <RefreshCw className={`w-4 h-4 ${isSearching ? "animate-spin" : ""}`} />
                        </button>
                    </div>

                    {selectedServiceIds.length === 0 ? (
                        <p className="text-xs text-on-surface-variant">Wybierz co najmniej jedną usługę.</p>
                    ) : isSearching && !availability ? (
                        <Loader2 className="w-5 h-5 animate-spin text-primary" aria-label="Szukanie wolnych barberów" />
                    ) : availability && availability.candidates.length === 0 ? (
                        <p className="text-xs text-on-surface-variant">Dziś nie ma już wolnego okna na wybrane usługi.</p>
                    ) : (
                        <ul className="flex flex-col gap-2">
                            {availability?.candidates.map((c, idx) => (
                                <li key={c.barberId}>
                                    <button
                                        type="button"
                                        onClick={() => pick(c)}
                                        disabled={isPending}
                                        aria-label={c.overtimeMinutes > 0 ? `${c.barberName}, ${c.startTime}: przekracza czas pracy o ${c.overtimeMinutes} min – wymaga potwierdzenia` : undefined}
                                        data-testid={c.overtimeMinutes > 0 ? "walkin-overtime-candidate" : undefined}
                                        className={`w-full min-h-14 p-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${c.overtimeMinutes > 0
                                                ? "bg-danger-bg/40 border-danger/60 hover:border-danger"
                                                : c === best && idx === 0
                                                    ? "bg-primary/10 border-primary"
                                                    : "bg-surface-container-lowest border-surface-container-high hover:border-primary/50"
                                            }`}
                                    >
                                        <span className="flex items-center gap-3 min-w-0">
                                            <Avatar seed={c.barberId} src={c.imageUrl} name={c.barberName} size="lg" />
                                            <span className="min-w-0">
                                                <span className="block text-sm font-bold text-on-surface truncate">{c.barberName}</span>
                                                <span className="block text-xs text-on-surface-variant">
                                                    {c.durationMinutes} min · {formatPLN(c.totalPrice)}
                                                </span>
                                                {c.overtimeMinutes > 0 && (
                                                    <span className="flex items-center gap-1 text-xs font-semibold text-danger-fg">
                                                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
                                                        Przekracza czas pracy o {c.overtimeMinutes} min
                                                    </span>
                                                )}
                                            </span>
                                        </span>
                                        <span className="text-right shrink-0">
                                            <span className="block text-sm font-bold tabular-nums text-on-surface">{c.startTime}</span>
                                            <span className={`block text-xs font-semibold ${c.waitMinutes <= 0 ? "text-success-fg" : "text-primary"}`}>
                                                {c === best && <Zap className="inline w-3 h-3 mr-0.5 -mt-0.5" aria-hidden="true" />}
                                                {waitLabel(c.waitMinutes)}
                                            </span>
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}

                    {availability && availability.unavailable.length > 0 && (
                        <p className="mt-2 text-xs text-on-surface-variant">
                            Niedostępni: {availability.unavailable.map((u) => `${u.barberName} (${u.reason})`).join(", ")}
                        </p>
                    )}
                </section>

                {overtimeTarget && (
                    <div role="alert" className="rounded-2xl border border-danger bg-danger-bg p-3 space-y-2" data-testid="walkin-overtime-confirm">
                        <p className="flex items-start gap-2 text-sm font-bold text-danger-fg">
                            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
                            Usługa przekracza czas pracy {overtimeTarget.barberName} o {overtimeTarget.overtimeMinutes} min
                        </p>
                        <p className="text-xs text-on-surface">
                            Zmiana kończy się o {overtimeTarget.shiftEnd}. Po zapisie zostanie wydłużona do {overtimeTarget.extendedShiftEnd} (koniec wizyty) – wpis trafi do dziennika zdarzeń.
                        </p>
                        <div className="flex flex-wrap justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setOvertimeTarget(null)}
                                disabled={isPending}
                                className="min-h-11 px-4 rounded-xl text-xs font-bold border border-surface-container-high text-on-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                Wróć
                            </button>
                            <button
                                type="button"
                                onClick={() => assign(overtimeTarget.barberId, overtimeTarget.startTime, true)}
                                disabled={isPending}
                                className="min-h-11 px-4 rounded-xl text-xs font-bold bg-danger-solid text-on-danger cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                {isPending ? <Spinner size="sm" variant="current" /> : <UserPlus className="w-4 h-4" aria-hidden />}
                                Potwierdź nadgodziny ({overtimeTarget.startTime})
                            </button>
                        </div>
                    </div>
                )}

                <section className="grid grid-cols-1 sm:grid-cols-2 gap-3" aria-label="Dane klienta (opcjonalne)">
                    <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-semibold text-on-surface">Imię (opcjonalnie)</span>
                        <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Klient z ulicy"
                            className="min-h-11 bg-surface-container-lowest border border-surface-container-high rounded-xl px-3 text-xs text-on-surface outline-none focus-visible:ring-2 focus-visible:ring-primary focus:border-primary"
                        />
                    </label>
                    <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-semibold text-on-surface">Telefon (opcjonalnie)</span>
                        <input
                            type="tel"
                            inputMode="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="Dopasuje stałego klienta"
                            className="min-h-11 bg-surface-container-lowest border border-surface-container-high rounded-xl px-3 text-xs text-on-surface outline-none focus-visible:ring-2 focus-visible:ring-primary focus:border-primary"
                        />
                    </label>
                </section>

                {best && (
                    <button
                        type="button"
                        onClick={() => assign(best.barberId, best.startTime)}
                        disabled={isPending}
                        className="min-h-12 w-full rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-container"
                    >
                        {isPending ? <Spinner size="sm" variant="current" /> : <UserPlus className="w-4 h-4" />}
                        <span>
                            Przypisz: {best.barberName}, {best.startTime} (Enter)
                        </span>
                    </button>
                )}
            </div>
        </Modal>
    );
}
