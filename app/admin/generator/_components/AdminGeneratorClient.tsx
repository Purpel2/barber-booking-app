"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/lib/ui/Modal";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive";
import { notify } from "@/lib/ui/notify";
import {
    FlaskConical,
    Sparkles,
    Play,
    Trash2,
    Calendar,
    User as UserIcon,
    RefreshCw,
    CheckCircle2,
    AlertTriangle,
    Search,
    ShieldAlert,
    SlidersHorizontal,
    ArrowUpRight,
    Check,
    Layers,
} from "lucide-react";
import {
    type GeneratorInitialData,
    type CustomGenerateParams,
    generateAppointmentsAction,
    runQuickPresetAction,
    deleteTestDataAction,
    deleteSingleReservationAction,
    resetUserStrikesAction,
    getGeneratorData,
} from "../actions";
import { btnDanger } from "@/lib/ui/buttons";
import { warsawDayKeyFromToday } from "@/lib/time-utils";

interface AdminGeneratorClientProps {
    initialData: GeneratorInitialData;
}

/**
 * Komponent klienta dla generatora danych testowych i symulatora salonu Fresh Cut.
 * Umożliwia uruchamianie gotowych scenariuszy (1-click), zaawansowane generowanie z parametrami,
 * bezpieczne usuwanie danych testowych oraz weryfikację ostatnich rezerwacji.
 *
 * @param props Właściwości zawierające dane początkowe z bazy.
 */
export default function AdminGeneratorClient({ initialData }: AdminGeneratorClientProps) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const [data, setData] = useState<GeneratorInitialData>(initialData);

    const [notification, setNotification] = useState<{
        type: "success" | "error" | "info";
        message: string;
    } | null>(null);

    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [selectedNoShowUserId, setSelectedNoShowUserId] = useState<string>(
        data.users[0]?.id || ""
    );

    const [formParams, setFormParams] = useState<CustomGenerateParams>({
        count: 20,
        startDate: warsawDayKeyFromToday(-30),
        endDate: warsawDayKeyFromToday(14),
        barberId: "ALL",
        userId: "RANDOM",
        serviceId: "RANDOM",
        statusMode: "REALISTIC",
        paymentMethod: "AUTO",
        avoidConflicts: true,
        respectWorkingHours: true,
        avoidLunchBreak: true,
        createTransactions: true,
        tagAsTestData: true,
    });

    const [tableFilter, setTableFilter] = useState<"ALL" | "TEST_ONLY">("ALL");
    const [searchQuery, setSearchQuery] = useState("");

    async function refreshData() {
        try {
            const updated = await getGeneratorData();
            setData(updated);
            router.refresh();
        } catch (err) {
            console.error("Błąd odświeżania:", err);
        }
    }

    function handlePreset(
        presetId: "FULL_MONTH_AND_FUTURE" | "TODAY_FULL_DAY" | "SIMULATE_NO_SHOW_STRIKE"
    ) {
        setNotification(null);
        startTransition(async () => {
            const res = await runQuickPresetAction(presetId, {
                targetUserId: presetId === "SIMULATE_NO_SHOW_STRIKE" ? selectedNoShowUserId : undefined,
            });

            if (res.success) {
                setNotification({
                    type: "success",
                    message: res.message || "Operacja zakończona pomyślnie!",
                });
                await refreshData();
            } else {
                setNotification({
                    type: "error",
                    message: res.error || "Wystąpił nieoczekiwany błąd.",
                });
            }
        });
    }

    function handleCustomGenerate(e: React.FormEvent) {
        e.preventDefault();
        setNotification(null);
        startTransition(async () => {
            const res = await generateAppointmentsAction(formParams);
            if (res.success) {
                setNotification({
                    type: "success",
                    message: res.message || `Pomyślnie wygenerowano ${res.generatedCount} wizyt!`,
                });
                await refreshData();
            } else {
                setNotification({
                    type: "error",
                    message: res.error || "Błąd generowania danych.",
                });
            }
        });
    }

    function handleDeleteTestData() {
        setShowDeleteModal(false);
        setNotification(null);
        startTransition(async () => {
            const res = await deleteTestDataAction();
            if (res.success) {
                setNotification({
                    type: "info",
                    message: res.message || "Usunięto dane testowe.",
                });
                await refreshData();
            } else {
                setNotification({
                    type: "error",
                    message: res.error || "Błąd usuwania danych testowych.",
                });
            }
        });
    }

    const [reservationToDelete, setReservationToDelete] = useState<string | null>(null);

    async function handleConfirmDeleteSingle() {
        if (!reservationToDelete) return;
        const res = await deleteSingleReservationAction(reservationToDelete);
        if (res.success) {
            notify.success("Wizyta została pomyślnie usunięta z bazy.");
            setReservationToDelete(null);
            await refreshData();
        } else {
            notify.error(res.error || "Nie udało się usunąć wizyty.");
        }
    }

    function handleResetStrikes(userId: string) {
        startTransition(async () => {
            const res = await resetUserStrikesAction(userId);
            if (res.success) {
                setNotification({
                    type: "success",
                    message: res.message || "Zresetowano konto użytkownika.",
                });
                await refreshData();
            }
        });
    }

    function setDateRangePreset(preset: "MONTH" | "TODAY" | "NEXT_WEEK" | "NEXT_TWO_WEEKS") {
        if (preset === "TODAY") {
            setFormParams((prev) => ({
                ...prev,
                startDate: warsawDayKeyFromToday(),
                endDate: warsawDayKeyFromToday(),
            }));
        } else if (preset === "MONTH") {
            setFormParams((prev) => ({
                ...prev,
                startDate: warsawDayKeyFromToday(-30),
                endDate: warsawDayKeyFromToday(),
            }));
        } else if (preset === "NEXT_WEEK") {
            setFormParams((prev) => ({
                ...prev,
                startDate: warsawDayKeyFromToday(),
                endDate: warsawDayKeyFromToday(7),
            }));
        } else if (preset === "NEXT_TWO_WEEKS") {
            setFormParams((prev) => ({
                ...prev,
                startDate: warsawDayKeyFromToday(),
                endDate: warsawDayKeyFromToday(14),
            }));
        }
    }

    const filteredReservations = data.recentReservations.filter((r) => {
        if (tableFilter === "TEST_ONLY" && !r.isTest) return false;
        if (!searchQuery.trim()) return true;

        const q = searchQuery.toLowerCase();
        const clientName = (r.user.fullName || "").toLowerCase();
        const clientEmail = (r.user.email || "").toLowerCase();
        const barberName = r.barber.name.toLowerCase();
        const serviceNames = r.services.map((s) => s.name.toLowerCase()).join(" ");

        return (
            clientName.includes(q) ||
            clientEmail.includes(q) ||
            barberName.includes(q) ||
            serviceNames.includes(q) ||
            r.id.toLowerCase().includes(q)
        );
    });

    const formatDateTime = (iso: string) => {
        const d = new Date(iso);
        return d.toLocaleString("pl-PL", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "UTC",
        });
    };

    return (
        <div className="w-full space-y-8 animate-in fade-in duration-300 pb-16">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-surface-container-high/60 pb-6">
                <div>
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20">
                            <FlaskConical className="w-6 h-6" />
                        </div>
                        <div>
                            <h1 className="text-2xl md:text-3xl font-headline font-black uppercase tracking-wider text-on-surface">
                                Generator Danych Testowych & Symulator
                            </h1>
                            <p className="text-sm text-on-surface-variant mt-0.5">
                                Narzędzie deweloperskie do symulowania ruchu salonu, sprawdzania wykresów, kar No-Show i weryfikacji kalendarza.
                            </p>
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Link
                        href="/admin/calendar"
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-surface-container border border-surface-container-high/60 text-on-surface hover:text-primary hover:border-primary/50 transition-colors"
                    >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Kalendarz Wizyt</span>
                        <ArrowUpRight className="w-3 h-3 text-on-surface-variant/60" />
                    </Link>
                    <Link
                        href="/admin"
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-surface-container border border-surface-container-high/60 text-on-surface hover:text-primary hover:border-primary/50 transition-colors"
                    >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Pulpit Analityki</span>
                        <ArrowUpRight className="w-3 h-3 text-on-surface-variant/60" />
                    </Link>
                    <Link
                        href="/admin/users"
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-surface-container border border-surface-container-high/60 text-on-surface hover:text-primary hover:border-primary/50 transition-colors"
                    >
                        <UserIcon className="w-3.5 h-3.5" />
                        <span>Baza Klientów</span>
                        <ArrowUpRight className="w-3 h-3 text-on-surface-variant/60" />
                    </Link>
                    <button
                        onClick={refreshData}
                        disabled={isPending}
                        className="p-2 rounded-xl bg-surface-container border border-surface-container-high/60 text-on-surface hover:text-primary transition-colors cursor-pointer"
                        title="Odśwież dane"
                    >
                        <RefreshCw className={`w-4 h-4 ${isPending ? "animate-spin" : ""}`} />
                    </button>
                </div>
            </div>

            {notification && (
                <div
                    className={`p-4 rounded-xl border flex items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 ${notification.type === "success"
                        ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-300"
                        : notification.type === "error"
                            ? "bg-red-950/40 border-red-500/40 text-red-300"
                            : "bg-primary/10 border-primary/30 text-primary"
                        }`}
                >
                    <div className="flex items-center gap-3">
                        {notification.type === "success" && <CheckCircle2 className="w-5 h-5 shrink-0" />}
                        {notification.type === "error" && <AlertTriangle className="w-5 h-5 shrink-0" />}
                        {notification.type === "info" && <Check className="w-5 h-5 shrink-0" />}
                        <p className="text-sm font-medium">{notification.message}</p>
                    </div>
                    <button
                        onClick={() => setNotification(null)}
                        className="text-xs uppercase font-bold tracking-wider hover:underline opacity-80 cursor-pointer"
                    >
                        Zamknij
                    </button>
                </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="bg-surface-container p-4 rounded-2xl border border-surface-container-high/60 flex flex-col">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant/70">Wszystkie Wizyty</span>
                    <span className="text-2xl font-black text-on-surface mt-1">{data.stats.totalReservations}</span>
                    <span className="text-[11px] text-on-surface-variant/60 mt-0.5">w bazie danych</span>
                </div>

                <div className="bg-surface-container p-4 rounded-2xl border border-primary/30 flex flex-col">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-primary">Wizyty Testowe</span>
                    <span className="text-2xl font-black text-primary mt-1">{data.stats.testReservations}</span>
                    <span className="text-[11px] text-primary/70 mt-0.5">[TEST_DATA]</span>
                </div>

                <div className="bg-surface-container p-4 rounded-2xl border border-surface-container-high/60 flex flex-col">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">Potwierdzone</span>
                    <span className="text-2xl font-black text-emerald-400 mt-1">{data.stats.confirmedReservations}</span>
                    <span className="text-[11px] text-on-surface-variant/60 mt-0.5">CONFIRMED</span>
                </div>

                <div className="bg-surface-container p-4 rounded-2xl border border-surface-container-high/60 flex flex-col">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-red-400">No-Show</span>
                    <span className="text-2xl font-black text-red-400 mt-1">{data.stats.noShowReservations}</span>
                    <span className="text-[11px] text-on-surface-variant/60 mt-0.5">Niestawiennictwo</span>
                </div>

                <div className="bg-surface-container p-4 rounded-2xl border border-surface-container-high/60 flex flex-col">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">Anulowane</span>
                    <span className="text-2xl font-black text-amber-400 mt-1">{data.stats.cancelledReservations}</span>
                    <span className="text-[11px] text-on-surface-variant/60 mt-0.5">CANCELLED</span>
                </div>

                <div className="bg-surface-container p-4 rounded-2xl border border-surface-container-high/60 flex flex-col">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-blue-400">Transakcje POS</span>
                    <span className="text-2xl font-black text-blue-400 mt-1">{data.stats.totalTransactions}</span>
                    <span className="text-[11px] text-on-surface-variant/60 mt-0.5">Kasa & Rejestr</span>
                </div>
            </div>

            <div className="bg-surface-container rounded-2xl border border-surface-container-high/60 p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <div className="flex items-center gap-2">
                            <Sparkles className="w-5 h-5 text-primary" />
                            <h2 className="text-lg font-bold font-headline text-on-surface tracking-wide uppercase">
                                Gotowe Scenariusze (1-Click Presets)
                            </h2>
                        </div>
                        <p className="text-xs text-on-surface-variant mt-0.5">
                            Błyskawiczne generowanie kompletnych pakietów danych testowych dopasowanych do Twojego kalendarza i analityki.
                        </p>
                    </div>

                    {data.stats.testReservations > 0 && (
                        <button
                            onClick={() => setShowDeleteModal(true)}
                            disabled={isPending}
                            className="min-h-11 flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-red-950/40 text-red-300 border border-red-500/40 hover:bg-red-900/50 hover:border-red-500 transition-colors cursor-pointer self-start sm:self-auto"
                        >
                            <Trash2 className="w-4 h-4 text-red-400" />
                            <span>Wyczyść dane testowe ({data.stats.testReservations})</span>
                        </button>
                    )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                    <div className="bg-surface-container-low p-5 rounded-xl border border-surface-container-high/60 flex flex-col justify-between gap-4 hover:border-primary/40 transition-colors group">
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/20 text-primary uppercase tracking-wider">
                                    Rekomendowany
                                </span>
                                <span className="text-xs font-mono text-on-surface-variant">~50 wizyt</span>
                            </div>
                            <h3 className="font-bold text-sm text-on-surface group-hover:text-primary transition-colors">
                                Miesiąc wstecz + 2 tyg. w przód
                            </h3>
                            <p className="text-xs text-on-surface-variant leading-relaxed">
                                Generuje ruch od miesiąca wstecz do 2 tygodni w przód dla wszystkich aktywnych barberów. Miks 80% potwierdzonych, anulowanych, 2-3 no-show oraz transakcje POS.
                            </p>
                        </div>
                        <button
                            onClick={() => handlePreset("FULL_MONTH_AND_FUTURE")}
                            disabled={isPending}
                            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary shadow-md shadow-primary/20 transition-colors cursor-pointer disabled:opacity-50 min-h-11"
                        >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>{isPending ? "Generowanie..." : "Uruchom Scenariusz"}</span>
                        </button>
                    </div>

                    <div className="bg-surface-container-low p-5 rounded-xl border border-surface-container-high/60 flex flex-col justify-between gap-4 hover:border-primary/40 transition-colors group">
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-950/60 text-emerald-400 border border-emerald-500/30 uppercase tracking-wider">
                                    Dziś
                                </span>
                                <span className="text-xs font-mono text-on-surface-variant">8 wizyt</span>
                            </div>
                            <h3 className="font-bold text-sm text-on-surface group-hover:text-primary transition-colors">
                                Dzisiejszy ruch salonu
                            </h3>
                            <p className="text-xs text-on-surface-variant leading-relaxed">
                                Zapełnia harmonogram na dzisiaj wizytami w godzinach 08:30 – 16:00 z przerwą obiadową. Idealne do podglądu kalendarza dziennego.
                            </p>
                        </div>
                        <button
                            onClick={() => handlePreset("TODAY_FULL_DAY")}
                            disabled={isPending}
                            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold bg-surface-container border border-surface-container-high/80 text-on-surface hover:text-primary hover:border-primary/50 transition-colors cursor-pointer disabled:opacity-50"
                        >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>{isPending ? "Generowanie..." : "Zaludnij Dzisiejszy Dzień"}</span>
                        </button>
                    </div>

                    <div className="bg-surface-container-low p-5 rounded-xl border border-surface-container-high/60 flex flex-col justify-between gap-4 hover:border-red-500/40 transition-colors group">
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-950/60 text-red-400 border border-red-500/30 uppercase tracking-wider">
                                    Kara & Blokada
                                </span>
                                <span className="text-xs font-mono text-on-surface-variant">3x NO_SHOW</span>
                            </div>
                            <h3 className="font-bold text-sm text-on-surface group-hover:text-red-400 transition-colors">
                                Symulacja 3x No-Show & Blokada
                            </h3>
                            <p className="text-xs text-on-surface-variant leading-relaxed">
                                Dodaje 3 niestawiennictwa dla wybranego klienta, podbija licznik ostrzeżeń do 3 i blokuje konto w celu przetestowania unblocka w /admin/users.
                            </p>
                            <div className="pt-1">
                                <label className="text-[10px] uppercase font-bold text-on-surface-variant/80 block mb-1">
                                    Klient do zablokowania:
                                </label>
                                <select
                                    value={selectedNoShowUserId}
                                    onChange={(e) => setSelectedNoShowUserId(e.target.value)}
                                    className="w-full bg-surface-container px-2.5 py-1.5 rounded-lg border border-surface-container-high/60 text-xs text-on-surface focus:outline-none focus:border-red-500"
                                >
                                    {data.users.map((u) => (
                                        <option key={u.id} value={u.id}>
                                            {u.fullName ? `${u.fullName} (${u.email})` : u.email}
                                        </option>
                                    ))}
                                </select>
                                <button
                                    type="button"
                                    onClick={() => handleResetStrikes(selectedNoShowUserId)}
                                    className="mt-1 text-[10px] text-on-surface-variant hover:text-emerald-400 font-semibold transition-colors block cursor-pointer"
                                >
                                    ↻ Zresetuj kary i odblokuj tego klienta
                                </button>
                            </div>
                        </div>
                        <button
                            onClick={() => handlePreset("SIMULATE_NO_SHOW_STRIKE")}
                            disabled={isPending}
                            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold bg-red-950/40 text-red-300 border border-red-500/40 hover:bg-red-900/50 hover:border-red-500 transition-colors cursor-pointer disabled:opacity-50"
                        >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>{isPending ? "Generowanie..." : "Wygeneruj 3x No-Show"}</span>
                        </button>
                    </div>
                </div>
            </div>

            <div className="bg-surface-container rounded-2xl border border-surface-container-high/60 p-6 space-y-6">
                <div>
                    <div className="flex items-center gap-2">
                        <SlidersHorizontal className="w-5 h-5 text-primary" />
                        <h2 className="text-lg font-bold font-headline text-on-surface tracking-wide uppercase">
                            Własny Kreator Wizyt (Parametry Niestandardowe)
                        </h2>
                    </div>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                        Dostosuj dokładną ilość, terminy, wybranego barbera, usługi, rozkład statusów oraz zasady unikania kolizji w salonie.
                    </p>
                </div>

                <form onSubmit={handleCustomGenerate} className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                        <div className="space-y-2">
                            <label className="text-xs font-bold uppercase tracking-wider text-on-surface flex justify-between">
                                <span>Liczba Wizyt do Wygenerowania</span>
                                <span className="font-mono text-primary font-black">{formParams.count} szt.</span>
                            </label>
                            <input
                                type="range"
                                min={1}
                                max={100}
                                value={formParams.count}
                                onChange={(e) => setFormParams({ ...formParams, count: Number(e.target.value) })}
                                className="w-full accent-primary cursor-pointer"
                            />
                            <div className="flex gap-1.5">
                                {[5, 10, 20, 50, 100].map((num) => (
                                    <button
                                        key={num}
                                        type="button"
                                        onClick={() => setFormParams({ ...formParams, count: num })}
                                        className={`min-h-11 flex-1 py-1 text-[11px] font-bold rounded-lg border transition-colors ${formParams.count === num
                                            ? "bg-primary text-on-primary border-primary"
                                            : "bg-surface-container-low text-on-surface-variant border-surface-container-high/60 hover:text-on-surface"
                                            }`}
                                    >
                                        {num}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="space-y-2">
                            <label className="text-xs font-bold uppercase tracking-wider text-on-surface block">
                                Zakres Dat (Od – Do)
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                                <input
                                    type="date"
                                    value={formParams.startDate}
                                    onChange={(e) => setFormParams({ ...formParams, startDate: e.target.value })}
                                    className="bg-surface-container-low px-3 py-2 rounded-xl border border-surface-container-high/60 text-xs text-on-surface focus:outline-none focus:border-primary"
                                />
                                <input
                                    type="date"
                                    value={formParams.endDate}
                                    onChange={(e) => setFormParams({ ...formParams, endDate: e.target.value })}
                                    className="bg-surface-container-low px-3 py-2 rounded-xl border border-surface-container-high/60 text-xs text-on-surface focus:outline-none focus:border-primary"
                                />
                            </div>
                            <div className="flex gap-1">
                                <button
                                    type="button"
                                    onClick={() => setDateRangePreset("MONTH")}
                                    className="text-[10px] text-primary hover:underline font-semibold"
                                >
                                    Miesiąc wstecz
                                </button>
                                <span className="text-[10px] text-on-surface-variant/40">•</span>
                                <button
                                    type="button"
                                    onClick={() => setDateRangePreset("TODAY")}
                                    className="text-[10px] text-primary hover:underline font-semibold"
                                >
                                    Dziś
                                </button>
                                <span className="text-[10px] text-on-surface-variant/40">•</span>
                                <button
                                    type="button"
                                    onClick={() => setDateRangePreset("NEXT_TWO_WEEKS")}
                                    className="text-[10px] text-primary hover:underline font-semibold"
                                >
                                    +2 tyg. w przód
                                </button>
                            </div>
                        </div>

                        <div className="space-y-2">
                            <label className="text-xs font-bold uppercase tracking-wider text-on-surface block">
                                Barber Realizujący
                            </label>
                            <select
                                value={formParams.barberId}
                                onChange={(e) => setFormParams({ ...formParams, barberId: e.target.value })}
                                className="w-full bg-surface-container-low px-3 py-2.5 rounded-xl border border-surface-container-high/60 text-xs text-on-surface focus:outline-none focus:border-primary"
                            >
                                <option value="ALL">Wszyscy barberzy (zrównoważony podział)</option>
                                {data.barbers.map((b) => (
                                    <option key={b.id} value={b.id}>
                                        {b.name} ({b.role || "Barber"})
                                    </option>
                                ))}
                            </select>
                            <span className="text-[10px] text-on-surface-variant/70 block">
                                Dostępnych barberów: {data.barbers.length}
                            </span>
                        </div>

                        <div className="space-y-2">
                            <label className="text-xs font-bold uppercase tracking-wider text-on-surface block">
                                Przypisany Klient
                            </label>
                            <select
                                value={formParams.userId}
                                onChange={(e) => setFormParams({ ...formParams, userId: e.target.value })}
                                className="w-full bg-surface-container-low px-3 py-2.5 rounded-xl border border-surface-container-high/60 text-xs text-on-surface focus:outline-none focus:border-primary"
                            >
                                <option value="RANDOM">Losowy zarejestrowany klient</option>
                                {data.users.map((u) => (
                                    <option key={u.id} value={u.id}>
                                        {u.fullName || "Bez nazwiska"} ({u.email})
                                    </option>
                                ))}
                            </select>
                            <span className="text-[10px] text-on-surface-variant/70 block">
                                Zarejestrowanych kont: {data.users.length}
                            </span>
                        </div>

                        <div className="space-y-2">
                            <label className="text-xs font-bold uppercase tracking-wider text-on-surface block">
                                Rodzaj Usługi
                            </label>
                            <select
                                value={formParams.serviceId}
                                onChange={(e) => setFormParams({ ...formParams, serviceId: e.target.value })}
                                className="w-full bg-surface-container-low px-3 py-2.5 rounded-xl border border-surface-container-high/60 text-xs text-on-surface focus:outline-none focus:border-primary"
                            >
                                <option value="RANDOM">Wszystkie usługi (losowy dobór)</option>
                                {data.services.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.name} ({s.price} zł, {s.duration} min)
                                    </option>
                                ))}
                            </select>
                            <span className="text-[10px] text-on-surface-variant/70 block">
                                Dostępnych usług: {data.services.length}
                            </span>
                        </div>

                        <div className="space-y-2">
                            <label className="text-xs font-bold uppercase tracking-wider text-on-surface block">
                                Rozkład Statusów
                            </label>
                            <select
                                value={formParams.statusMode}
                                onChange={(e) =>
                                    setFormParams({
                                        ...formParams,
                                        statusMode: e.target.value as CustomGenerateParams["statusMode"],
                                    })
                                }
                                className="w-full bg-surface-container-low px-3 py-2.5 rounded-xl border border-surface-container-high/60 text-xs text-on-surface focus:outline-none focus:border-primary"
                            >
                                <option value="REALISTIC">Inteligentny / Realistyczny (85% zrealizowane, reszta anulowane/no-show)</option>
                                <option value="CONFIRMED">Tylko Potwierdzone (CONFIRMED)</option>
                                <option value="NO_SHOW">Tylko Niestawiennictwo (NO_SHOW)</option>
                                <option value="CANCELLED">Tylko Anulowane (CANCELLED)</option>
                                <option value="MIXED">Równomierny miks</option>
                            </select>
                        </div>

                        <div className="space-y-2">
                            <label className="text-xs font-bold uppercase tracking-wider text-on-surface block">
                                Metoda Płatności
                            </label>
                            <select
                                value={formParams.paymentMethod}
                                onChange={(e) =>
                                    setFormParams({
                                        ...formParams,
                                        paymentMethod: e.target.value as CustomGenerateParams["paymentMethod"],
                                    })
                                }
                                className="w-full bg-surface-container-low px-3 py-2.5 rounded-xl border border-surface-container-high/60 text-xs text-on-surface focus:outline-none focus:border-primary"
                            >
                                <option value="AUTO">Automatycznie dopasowana (Online lub w salonie)</option>
                                <option value="ONLINE">Płatność Online (np. Przelewy24 / BLIK)</option>
                                <option value="ON_SITE">Płatność na miejscu (Kasa fiskalna)</option>
                            </select>
                        </div>

                        <div className="space-y-2.5 pt-1">
                            <label className="text-xs font-bold uppercase tracking-wider text-on-surface block mb-1">
                                Reguły i Filtry Logiczne
                            </label>
                            <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={formParams.avoidConflicts}
                                    onChange={(e) => setFormParams({ ...formParams, avoidConflicts: e.target.checked })}
                                    className="accent-primary rounded"
                                />
                                <span>Pilnuj braku nakładania się wizyt</span>
                            </label>
                            <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={formParams.avoidLunchBreak}
                                    onChange={(e) => setFormParams({ ...formParams, avoidLunchBreak: e.target.checked })}
                                    className="accent-primary rounded"
                                />
                                <span>Omiń przerwę obiadową (12:00–13:00)</span>
                            </label>
                            <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={formParams.createTransactions}
                                    onChange={(e) => setFormParams({ ...formParams, createTransactions: e.target.checked })}
                                    className="accent-primary rounded"
                                />
                                <span>Twórz transakcje fiskalne dla opłaconych</span>
                            </label>
                            <label className="flex items-center gap-2 text-xs text-primary font-semibold cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={formParams.tagAsTestData}
                                    onChange={(e) => setFormParams({ ...formParams, tagAsTestData: e.target.checked })}
                                    className="accent-primary rounded"
                                />
                                <span>Oznacz tagiem [TEST_DATA] (bezpieczne usuwanie)</span>
                            </label>
                        </div>
                    </div>

                    <div className="flex justify-end pt-2 border-t border-surface-container-high/40">
                        <button
                            type="submit"
                            disabled={isPending}
                            className="flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary shadow-lg shadow-primary/20 transition-colors cursor-pointer disabled:opacity-50 min-h-11"
                        >
                            <Sparkles className="w-4 h-4 fill-current" />
                            <span>{isPending ? "Generowanie..." : `Wygeneruj ${formParams.count} Wizyt Testowych`}</span>
                        </button>
                    </div>
                </form>
            </div>

            <div className="bg-surface-container rounded-2xl border border-surface-container-high/60 p-6 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <h2 className="text-lg font-bold font-headline text-on-surface tracking-wide uppercase">
                            Rejestr Ostatnich Rezerwacji ({filteredReservations.length})
                        </h2>
                        <p className="text-xs text-on-surface-variant mt-0.5">
                            Podgląd wpisów w bazie. Możesz pojedynczo usuwać niepotrzebne wizyty lub resetować ostrzeżenia.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center bg-surface-container-low rounded-xl border border-surface-container-high/60 p-1">
                            <button
                                onClick={() => setTableFilter("ALL")}
                                className={`min-h-11 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${tableFilter === "ALL"
                                    ? "bg-primary text-on-primary shadow-sm"
                                    : "text-on-surface-variant hover:text-on-surface"
                                    }`}
                            >
                                Wszystkie ({data.recentReservations.length})
                            </button>
                            <button
                                onClick={() => setTableFilter("TEST_ONLY")}
                                className={`min-h-11 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${tableFilter === "TEST_ONLY"
                                    ? "bg-primary text-on-primary shadow-sm"
                                    : "text-on-surface-variant hover:text-on-surface"
                                    }`}
                            >
                                Tylko Testowe ({data.recentReservations.filter((r) => r.isTest).length})
                            </button>
                        </div>

                        <div className="relative min-w-55">
                            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant/60" />
                            <input
                                type="text"
                                placeholder="Szukaj klienta, usługi..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full bg-surface-container-low pl-9 pr-3 py-1.5 rounded-xl border border-surface-container-high/60 text-xs text-on-surface placeholder:text-on-surface-variant/50 focus:outline-none focus:border-primary"
                            />
                        </div>
                    </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-surface-container-high/60">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-surface-container-low text-[10px] uppercase tracking-wider text-on-surface-variant font-bold border-b border-surface-container-high/60">
                            <tr>
                                <th className="px-4 py-3">Termin Wizyty</th>
                                <th className="px-4 py-3">Klient</th>
                                <th className="px-4 py-3">Barber</th>
                                <th className="px-4 py-3">Usługi</th>
                                <th className="px-4 py-3">Kwota & Płatność</th>
                                <th className="px-4 py-3">Status</th>
                                <th className="px-4 py-3">Oznaczenie</th>
                                <th className="px-4 py-3 text-right">Akcja</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-surface-container-high/40">
                            {filteredReservations.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="px-4 py-8 text-center text-on-surface-variant">
                                        Brak rezerwacji pasujących do wybranych filtrów.
                                    </td>
                                </tr>
                            ) : (
                                filteredReservations.map((res) => {
                                    const statusBadge =
                                        res.status === "CONFIRMED" ? (
                                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-950/60 text-emerald-400 border border-emerald-500/30">
                                                POTWIERDZONA
                                            </span>
                                        ) : res.status === "NO_SHOW" ? (
                                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-red-950/60 text-red-400 border border-red-500/30">
                                                NO_SHOW
                                            </span>
                                        ) : (
                                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-950/60 text-amber-400 border border-amber-500/30">
                                                ANULOWANA
                                            </span>
                                        );

                                    return (
                                        <tr key={res.id} className="hover:bg-surface-container-low/60 transition-colors">
                                            <td className="px-4 py-3 font-mono">
                                                <div className="font-semibold text-on-surface">{formatDateTime(res.startTime)}</div>
                                                <div className="text-[10px] text-on-surface-variant/60">
                                                    do {formatDateTime(res.endTime).slice(11)}
                                                </div>
                                            </td>

                                            <td className="px-4 py-3">
                                                <div className="font-semibold text-on-surface">
                                                    {res.user.fullName || "Klient Salonu"}
                                                </div>
                                                <div className="text-[10px] text-on-surface-variant font-mono">
                                                    {res.user.email}
                                                </div>
                                            </td>

                                            <td className="px-4 py-3 font-semibold text-on-surface">
                                                {res.barber.name}
                                            </td>

                                            <td className="px-4 py-3">
                                                <div className="max-w-50 truncate font-medium text-on-surface">
                                                    {res.services.map((s) => s.name).join(", ") || "Usługa"}
                                                </div>
                                            </td>

                                            <td className="px-4 py-3">
                                                <div className="font-bold text-on-surface font-mono">{res.totalPrice} zł</div>
                                                <div className="text-[10px] text-on-surface-variant/70">
                                                    {res.paymentMethod === "ONLINE" ? "Online" : "Na miejscu"} •{" "}
                                                    <span className={res.paymentStatus === "PAID" ? "text-emerald-400 font-semibold" : "text-amber-400"}>
                                                        {res.paymentStatus === "PAID" ? "Opłacono" : "Oczekuje"}
                                                    </span>
                                                </div>
                                            </td>

                                            <td className="px-4 py-3">{statusBadge}</td>

                                            <td className="px-4 py-3">
                                                {res.isTest ? (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-primary/20 text-primary border border-primary/30">
                                                        <Sparkles className="w-2.5 h-2.5" />
                                                        <span>TEST_DATA</span>
                                                    </span>
                                                ) : (
                                                    <span className="text-[10px] text-on-surface-variant/60">Standard</span>
                                                )}
                                            </td>

                                            <td className="px-4 py-3 text-right">
                                                <button
                                                    onClick={() => setReservationToDelete(res.id)}
                                                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl bg-surface-container-low text-on-surface-variant hover:text-red-400 hover:bg-red-950/40 transition-colors cursor-pointer"
                                                    title="Usuń tę rezerwację"
                                                    aria-label="Usuń tę rezerwację"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <Modal
                isOpen={showDeleteModal}
                onClose={() => setShowDeleteModal(false)}
                title="Usunąć dane testowe?"
                subtitle="Operacja jest bezpieczna dla prawdziwych rezerwacji."
                icon={<AlertTriangle className="w-5 h-5 text-danger" />}
                size="md"
                accentBorder="danger"
                footer={
                    <div className="flex items-center justify-end gap-3 w-full">
                        <button
                            type="button"
                            onClick={() => setShowDeleteModal(false)}
                            className="min-h-11 px-4 py-2 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors cursor-pointer"
                        >
                            Anuluj
                        </button>
                        <button
                            type="button"
                            onClick={handleDeleteTestData}
                            disabled={isPending}
                            className={btnDanger()}
                        >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{isPending ? "Usuwanie..." : "Tak, wyczyść dane testowe"}</span>
                        </button>
                    </div>
                }
            >
                <div className="text-xs text-on-surface-variant space-y-2 leading-relaxed bg-surface-container-low p-4 rounded-xl border border-surface-container-high/40">
                    <p>
                        Usuniętych zostanie <strong>{data.stats.testReservations}</strong> wizyt oznaczonych flagą <code className="text-primary font-bold">[TEST_DATA]</code> oraz powiązane z nimi transakcje kasowe.
                    </p>
                    <p className="text-emerald-400">
                        ✓ Twoje oryginalne rezerwacje klientów pozostaną nienaruszone.
                    </p>
                    <p className="text-on-surface-variant/80">
                        ✓ Liczniki niestawiennictw (No-Show) klientów zostaną automatycznie przeliczone na podstawie realnych danych.
                    </p>
                </div>
            </Modal>

            <ConfirmDestructive
                isOpen={Boolean(reservationToDelete)}
                title="Usunięcie rezerwacji"
                description="Czy na pewno chcesz trwale usunąć tę wizytę z bazy danych? Operacja nie może zostać cofnięta."
                confirmButtonText="Usuń wizytę"
                onConfirm={handleConfirmDeleteSingle}
                onClose={() => setReservationToDelete(null)}
            />
        </div>
    );
}
