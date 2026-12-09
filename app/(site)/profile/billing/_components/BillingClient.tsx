"use client";

import { useState, useEffect, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, CreditCard, PauseCircle, PlayCircle, X, FileText, Check } from "lucide-react";
import { formatDate } from "@/lib/format";
import { notify } from "@/lib/ui/notify";
import {
    getSubscriptionActivationStatus,
    createBillingPortalSessionAction,
    switchSubscriptionPlan,
    cancelPlanChange,
    togglePauseSubscription,
    cancelSubscription,
    reactivateSubscription,
    getPaymentReceiptAction,
} from "../actions";

export interface BillingPlan {

    id: string;
    name: string;
    price: number;
    interval: string;
    features: string[];
    isPopular: boolean;
}

export interface BillingSubscription {

    id: string;
    status: string;
    expiresAt: string;
    cancelAtPeriodEnd: boolean;
    paymentMethod: string;
    createdAt: string;
    plan: BillingPlan;
    pendingPlan: { id: string; name: string; price: number } | null;
}

interface BillingClientProps {

    user: {
        id: string;
        fullName: string;
        email: string;
        createdAt: string;
    };
    activeSubscription: BillingSubscription | null;
    availablePlans: BillingPlan[];
    documents: BillingDocument[];
    hasStripeCustomer: boolean;
}

export interface BillingDocument {
    id: string;
    date: string;
    label: string;
    amount: number;
    kind: "STRIPE_INVOICE" | "STRIPE_RECEIPT" | "STRIPE_PENDING" | "IN_SALON";
    url: string | null;
}

/**
 * Funkcja BillingClient renderuje interfejs użytkownika dla sekcji rozliczeń i subskrypcji w profilu użytkownika. Umożliwia zarządzanie subskrypcjami, metodami płatności oraz historią faktur.
 * @param activeSubscription - Obiekt reprezentujący aktywną subskrypcję użytkownika lub null, jeśli brak aktywnej subskrypcji.
 * @param availablePlans - Tablica obiektów reprezentujących dostępne plany subskrypcji.
 * @returns Zwraca element JSX reprezentujący interfejs użytkownika dla sekcji rozliczeń i subskrypcji.
 */
export default function BillingClient({
    activeSubscription,
    availablePlans,
    documents,
    hasStripeCustomer,
}: BillingClientProps) {
    const [isPending, startTransition] = useTransition();
    const router = useRouter();
    const [activation, setActivation] = useState<"idle" | "waiting" | "timeout">("idle");
    const [isOpeningPortal, setIsOpeningPortal] = useState(false);
    const openPortal = async () => {
        setIsOpeningPortal(true);
        const res = await createBillingPortalSessionAction().catch(() => ({ error: "Nie udało się otworzyć panelu płatności.", url: undefined }));
        if (res.url) {
            window.location.assign(res.url);
            return;
        }
        setIsOpeningPortal(false);
        notify.error(res.error ?? "Nie udało się otworzyć panelu płatności.");
    };

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.get("success") !== "true") return;
        const sessionId = params.get("session_id") ?? undefined;
        window.history.replaceState({}, "", window.location.pathname);
        if (activeSubscription) {
            notify.success("Karnet VIP jest aktywny.");
            return;
        }
        let alive = true;
        let attempts = 0;
        setActivation("waiting");
        const tick = async () => {
            attempts++;
            const res = await getSubscriptionActivationStatus(sessionId).catch(() => ({ active: false, planName: null }));
            if (!alive) return;
            if (res.active) {
                setActivation("idle");
                notify.success(`Karnet ${res.planName ?? "VIP"} został aktywowany.`);
                router.refresh();
                return;
            }
            if (attempts >= 30) return setActivation("timeout");
            window.setTimeout(tick, 2000);
        };
        void tick();
        return () => {
            alive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const [isChangePlanOpen, setIsChangePlanOpen] = useState(false);
    const [isConfirmCancelOpen, setIsConfirmCancelOpen] = useState(false);
    const handleTogglePause = () => {
        if (!activeSubscription) return;
        startTransition(async () => {
            const res = await togglePauseSubscription(activeSubscription.id);
            if (res.success) {
                notify.success(res.message);
            } else {
                notify.error(res.message || "Błąd podczas aktualizacji.");
            }
        });
    };

    const handleCancelSubscription = () => {
        if (!activeSubscription) return;
        startTransition(async () => {
            const res = await cancelSubscription(activeSubscription.id);
            if (res.success) {
                setIsConfirmCancelOpen(false);
                notify.success(res.message);
            } else {
                notify.error(res.message || "Błąd podczas wyłączania odnawiania.");
            }
        });
    };

    const handleReactivate = () => {
        if (!activeSubscription) return;
        startTransition(async () => {
            const res = await reactivateSubscription(activeSubscription.id);
            if (res.success) {
                notify.success(res.message);
            } else {
                notify.error(res.message || "Błąd podczas włączania odnawiania.");
            }
        });
    };

    const handlePlanSelect = (planId: string) => {
        startTransition(async () => {
            const res = await switchSubscriptionPlan(planId);
            if (res.success) {
                setIsChangePlanOpen(false);
                notify.success(res.message);
            } else {
                notify.error(res.message || "Błąd podczas zmiany pakietu.");
            }
        });
    };

    const handleCancelPlanChange = () => {
        if (!activeSubscription) return;
        startTransition(async () => {
            const res = await cancelPlanChange(activeSubscription.id);
            if (res.success) notify.success(res.message);
            else notify.error(res.message || "Nie udało się anulować zmiany pakietu.");
        });
    };

    const isPaused = activeSubscription?.status === "PAUSED";
    const isCanceled = activeSubscription?.status === "CANCELED";
    const isActive = Boolean(activeSubscription && !isPaused && !isCanceled);
    const renewsAutomatically = Boolean(activeSubscription && !isCanceled && !activeSubscription.cancelAtPeriodEnd);
    const hasAnySubscription = Boolean(activeSubscription);

    const formattedExpiresAt = activeSubscription
        ? formatDate(activeSubscription.expiresAt, "d MMMM yyyy")
        : "";

    return (
        <div className="space-y-8 w-full">
            {activation !== "idle" && (
                <div role="status" aria-live="polite" className="p-4 rounded-2xl border border-primary/30 bg-primary/10 text-sm text-on-surface">
                    {activation === "waiting"
                        ? "Płatność przyjęta – aktywujemy pakiet (zwykle kilka sekund)…"
                        : "Aktywacja trwa dłużej niż zwykle. Odśwież stronę za chwilę – jeśli karnet nadal się nie pojawi, skontaktuj się z salonem."}
                </div>
            )}
            <section className="pb-6 border-b border-surface-container-high/80">
                <div>
                    <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-on-surface">
                        Subskrypcje i rozliczenia
                    </h1>
                    <p className="text-xs text-on-surface-variant mt-1">
                        Twój pakiet VIP, odnowienia i potwierdzenia płatności.
                    </p>
                </div>
            </section>

            {hasAnySubscription && activeSubscription ? (
                <section className="bg-surface-container border border-surface-container-high rounded-2xl p-6 sm:p-8 relative overflow-hidden shadow-xl">
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 sm:gap-8 items-start relative z-10">
                        <div className="xl:col-span-4 space-y-3">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className={`inline-flex items-center text-xs font-semibold tracking-wide px-2.5 py-0.5 rounded-lg border ${isActive
                                    ? "text-primary bg-primary/10 border-primary/25"
                                    : isPaused
                                        ? "text-warning-fg bg-warning-bg border-warning-border"
                                        : "text-on-surface-variant bg-surface-container-high border-outline-variant/25"
                                    }`}>
                                    {isActive ? "Subskrypcja aktywna" : isPaused ? "Subskrypcja wstrzymana" : `Subskrypcja wygasa: ${formattedExpiresAt}`}
                                </span>
                            </div>

                            <div>
                                <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-on-surface">
                                    Fresh Cut VIP – {activeSubscription.plan.name}
                                </h2>
                                <div className="mt-2 flex items-baseline gap-2">
                                    <span className="font-headline text-3xl sm:text-4xl font-black text-primary">
                                        {activeSubscription.plan.price} zł
                                    </span>
                                    <span className="text-xs text-on-surface-variant uppercase tracking-wider font-semibold">
                                        / {activeSubscription.plan.interval}
                                    </span>
                                </div>
                                {activeSubscription.pendingPlan && (
                                    <div className="mt-3 rounded-xl border border-primary/30 bg-primary/10 p-3 space-y-2" data-testid="pending-plan">
                                        <p className="text-xs text-on-surface">
                                            Od <strong>{formattedExpiresAt}</strong>: pakiet <strong>{activeSubscription.pendingPlan.name}</strong> ({activeSubscription.pendingPlan.price} zł / {activeSubscription.plan.interval}).
                                            Do tego dnia korzystasz z obecnego pakietu.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={handleCancelPlanChange}
                                            disabled={isPending}
                                            className="min-h-11 px-3 rounded-xl text-xs font-semibold bg-surface-container-high border border-outline-variant/20 text-on-surface hover:text-primary cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        >
                                            Anuluj zmianę
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="xl:col-span-4 xl:border-l xl:border-surface-container-high/60 xl:pl-6 space-y-2">
                            <span className="text-xs uppercase font-bold tracking-wider text-on-surface-variant/70 block mb-2">
                                Przywileje pakietu
                            </span>
                            <div className="space-y-1.5">
                                {activeSubscription.plan.features.map((feature, idx) => (
                                    <div key={idx} className="flex items-start gap-2 text-xs text-on-surface">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                                        <span className="leading-snug">{feature}</span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="xl:col-span-4 xl:border-l xl:border-surface-container-high/60 xl:pl-6 flex flex-col justify-between gap-4">
                            <div className="space-y-2">
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setIsChangePlanOpen(true)}
                                        disabled={isPending || isPaused || !renewsAutomatically}
                                        title={isPaused ? "Wznów karnet, aby zmienić pakiet" : !renewsAutomatically ? "Włącz automatyczne odnawianie, aby zmienić pakiet" : undefined}
                                        className="inline-flex flex-1 py-2 px-3 rounded-xl text-xs font-bold uppercase tracking-wider text-center transition-all cursor-pointer disabled:opacity-50 bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary shadow-md shadow-primary/10 whitespace-nowrap min-h-11 items-center justify-center"
                                    >
                                        Zmień pakiet
                                    </button>

                                    {(isActive || isPaused) && (
                                        <button
                                            type="button"
                                            onClick={handleTogglePause}
                                            disabled={isPending}
                                            className="flex-1 py-2 px-3 rounded-xl bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-xs font-semibold text-on-surface hover:text-primary transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                                        >
                                            {isPaused ? (
                                                <>
                                                    <PlayCircle className="w-3.5 h-3.5 text-primary" />
                                                    <span>Wznów karnet</span>
                                                </>
                                            ) : (
                                                <>
                                                    <PauseCircle className="w-3.5 h-3.5 text-on-surface-variant" />
                                                    <span>Wstrzymaj karnet</span>
                                                </>
                                            )}
                                        </button>
                                    )}
                                </div>

                            </div>

                            <div className="pt-3 border-t border-surface-container-high/60 space-y-1.5">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-medium text-on-surface">
                                        Automatyczne odnawianie:
                                    </span>

                                    <button
                                        type="button"
                                        onClick={renewsAutomatically ? () => setIsConfirmCancelOpen(true) : handleReactivate}
                                        disabled={isPending || isCanceled}
                                        className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-surface-container-high hover:bg-surface-bright border border-outline-variant/30 text-xs font-medium text-on-surface transition-all cursor-pointer disabled:opacity-50"
                                        title={renewsAutomatically ? "Wyłącz automatyczne odnawianie" : "Włącz automatyczne odnawianie"}
                                    >
                                        <div className={`w-7 h-3.5 rounded-full p-0.5 transition-colors flex items-center ${renewsAutomatically ? "bg-primary" : "bg-on-surface-variant/40"}`}>
                                            <div className={`w-2.5 h-2.5 rounded-full bg-background transition-transform ${renewsAutomatically ? "translate-x-3.5" : "translate-x-0"}`} />
                                        </div>
                                        <span className="text-xs font-medium">{renewsAutomatically ? "Włączone" : "Wyłączone"}</span>
                                    </button>
                                </div>

                                <p className="text-xs text-on-surface-variant leading-tight">
                                    {isPaused ? (
                                        <>Odnawianie wstrzymane: wizyty z pakietu działają do <strong className="text-on-surface font-semibold">{formattedExpiresAt}</strong>, potem bez kolejnej opłaty.</>
                                    ) : renewsAutomatically ? (
                                        <>
                                            Kolejna opłata: <strong className="text-on-surface font-semibold">{activeSubscription.plan.price} zł</strong> zostanie pobrana <strong className="text-on-surface font-semibold">{formattedExpiresAt}</strong>
                                        </>
                                    ) : (
                                        <>
                                            Brak automatycznych opłat • Ważny do <strong className="text-on-surface font-semibold">{formattedExpiresAt}</strong>
                                        </>
                                    )}
                                </p>
                            </div>
                        </div>
                    </div>
                </section>
            ) : (
                <section className="bg-surface-container border border-surface-container-high rounded-2xl p-6 sm:p-8 relative overflow-hidden shadow-xl">
                    <div className="max-w-2xl space-y-2 mb-6">
                        <span className="text-xs font-bold uppercase tracking-label text-primary block">
                            Karnety Członkowskie VIP
                        </span>
                        <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-on-surface">
                            Wybierz abonament dla siebie
                        </h2>
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                            Płać raz w miesiącu i korzystaj z regularnych wizyt, darmowego odświeżania zarostu oraz zniżki na kosmetyki w salonie.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-surface-container-high/60">
                        {availablePlans.map((plan) => (
                            <div
                                key={plan.id}
                                className={`p-6 rounded-2xl border flex flex-col justify-between transition-all ${plan.isPopular
                                    ? "bg-surface-container/60 border-primary shadow-xl shadow-primary/5"
                                    : "bg-surface-container/30 border-surface-container-high/60 hover:border-outline-variant/40"
                                    }`}
                            >
                                <div>
                                    <div className="flex items-center justify-between mb-2">
                                        <h4 className="font-headline font-bold text-base text-on-surface uppercase tracking-tight">
                                            {plan.name}
                                        </h4>
                                        {plan.isPopular && (
                                            <span className="text-xs font-bold uppercase tracking-wider text-primary bg-primary/15 border border-primary/25 px-2.5 py-0.5 rounded-md">
                                                Najczęściej wybierany
                                            </span>
                                        )}
                                    </div>

                                    <p className="font-headline font-black text-2xl sm:text-3xl text-primary mb-4">
                                        {plan.price} zł{" "}
                                        <span className="text-xs text-on-surface-variant uppercase font-semibold">
                                            / {plan.interval}
                                        </span>
                                    </p>

                                    <ul className="space-y-2.5 mb-6 pt-1">
                                        {plan.features.map((feature, idx) => (
                                            <li key={idx} className="flex items-start gap-2.5 text-xs text-on-surface">
                                                <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                                                <span className="leading-snug">{feature}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>

                                <Link
                                    href={`/membership/checkout?plan=${encodeURIComponent(plan.id)}`}
                                    className={`w-full py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider text-center transition-all ${plan.isPopular
                                        ? "bg-primary text-on-primary hover:bg-primary-hover shadow-md shadow-primary/10"
                                        : "bg-surface-container-high hover:bg-primary hover:text-background text-on-surface"
                                        }`}
                                >
                                    Wybierz {plan.name}
                                </Link>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            <section aria-labelledby="billing-docs-h" className="bg-surface-container border border-surface-container-high rounded-2xl p-6 space-y-4 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-primary" aria-hidden />
                        <h2 id="billing-docs-h" className="text-sm font-bold uppercase tracking-wider text-on-surface">Potwierdzenia płatności</h2>
                    </div>
                    {hasStripeCustomer && (
                        <button
                            type="button"
                            onClick={() => void openPortal()}
                            disabled={isOpeningPortal}
                            className="min-h-11 px-4 rounded-xl border border-primary/40 text-primary text-xs font-bold inline-flex items-center gap-2 hover:bg-primary/10 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <CreditCard className="w-4 h-4" aria-hidden />
                            {isOpeningPortal ? "Otwieranie…" : "Zarządzaj płatnościami"}
                        </button>
                    )}
                </div>
                {documents.length === 0 ? (
                    <p className="text-xs text-on-surface-variant leading-relaxed">
                        Potwierdzenia pojawią się tu po pierwszej płatności online. Płatności za wizyty
                        opłacane w salonie potwierdza paragon wydany na miejscu.
                    </p>
                ) : (
                    <ul className="divide-y divide-surface-container-high/60">
                        {documents.map((d) => (
                            <li key={d.id} className="py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 min-w-0">
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-semibold text-on-surface truncate">{d.label}</p>
                                    <p className="text-xs text-on-surface-variant tabular-nums">
                                        {formatDate(d.date, "dd.MM.yyyy")} · {d.amount.toFixed(2).replace(".", ",")} zł
                                    </p>
                                </div>
                                {d.url ? (
                                    <a
                                        href={d.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="min-h-11 px-3 rounded-xl border border-surface-container-high text-xs font-bold text-on-surface inline-flex items-center gap-1.5 hover:border-primary/40 hover:text-primary self-start sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                        <FileText className="w-4 h-4" aria-hidden /> Pobierz potwierdzenie
                                        <span className="sr-only"> (otwiera się w nowej karcie)</span>
                                    </a>
                                ) : d.kind === "STRIPE_PENDING" ? (
                                    <ReceiptFetchButton transactionId={d.id} />
                                ) : (
                                    <span className="text-xs text-on-surface-variant self-start sm:self-auto">Opłacono w salonie · paragon w salonie</span>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {isChangePlanOpen && (
                <div className="fixed inset-0 z-50 bg-modal-backdrop backdrop-blur-sm flex p-3 sm:p-4 overflow-y-auto overscroll-contain animate-in fade-in duration-200">
                    <div className="m-auto bg-surface-container-low border border-surface-container-high rounded-2xl max-w-3xl w-full p-5 sm:p-8 text-on-surface shadow-2xl space-y-6 relative">
                        <div className="flex items-center justify-between border-b border-surface-container-high/60 pb-4">
                            <div>
                                <span className="text-xs uppercase font-bold tracking-widest text-primary block">
                                    Zarządzanie Karnetem
                                </span>
                                <h3 className="font-headline font-bold text-xl text-on-surface mt-0.5">
                                    Wybierz pakiet VIP
                                </h3>
                                <p className="text-xs text-on-surface-variant mt-1">
                                    Nowy pakiet zacznie działać od {formattedExpiresAt}, czyli od kolejnego odnowienia. Do tego dnia zostaje obecny pakiet i jego wizyty, bez dopłat.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsChangePlanOpen(false)}
                                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-all cursor-pointer"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {availablePlans.map((plan) => {
                                const isCurrent = activeSubscription?.plan.id === plan.id;
                                const isScheduled = activeSubscription?.pendingPlan?.id === plan.id;
                                const hasPending = Boolean(activeSubscription?.pendingPlan);
                                const selectDisabled = (isCurrent && !hasPending) || isScheduled || isPending;

                                return (
                                    <div
                                        key={plan.id}
                                        className={`p-5 rounded-xl border flex flex-col justify-between transition-all ${isCurrent
                                            ? "bg-surface-container/70 border-primary ring-1 ring-primary/40 shadow-lg"
                                            : plan.isPopular
                                                ? "bg-surface-container/40 border-primary/40"
                                                : "bg-surface-container/20 border-surface-container-high/60"
                                            }`}
                                    >
                                        <div className="space-y-3">
                                            <div className="flex items-center justify-between">
                                                <h4 className="font-headline font-bold text-base text-on-surface uppercase">
                                                    {plan.name}
                                                </h4>
                                                {isCurrent ? (
                                                    <span className="text-xs font-bold uppercase tracking-wider text-primary bg-primary/10 border border-primary/25 px-2 py-0.5 rounded">
                                                        Twój plan
                                                    </span>
                                                ) : isScheduled ? (
                                                    <span className="text-xs font-bold uppercase tracking-wider text-primary bg-primary/10 border border-primary/25 px-2 py-0.5 rounded">
                                                        Od {formatDate(activeSubscription!.expiresAt, "d MMM")}
                                                    </span>
                                                ) : plan.isPopular ? (
                                                    <span className="text-xs font-bold uppercase tracking-wider text-primary bg-primary/15 px-2 py-0.5 rounded">
                                                        Najczęściej wybierany
                                                    </span>
                                                ) : null}
                                            </div>

                                            <div className="flex items-baseline gap-1">
                                                <span className="font-headline font-black text-2xl sm:text-3xl text-primary">
                                                    {plan.price}
                                                </span>
                                                <span className="text-xs text-on-surface-variant uppercase font-semibold">
                                                    zł / {plan.interval}
                                                </span>
                                            </div>

                                            <ul className="space-y-2 pt-2 border-t border-surface-container-high/40">
                                                {plan.features.map((feature, fIdx) => (
                                                    <li key={fIdx} className="flex items-start gap-2 text-xs text-on-surface-variant">
                                                        <Check className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                                                        <span>{feature}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>

                                        <button
                                            type="button"
                                            disabled={selectDisabled}
                                            onClick={() => handlePlanSelect(plan.id)}
                                            className={`mt-5 w-full py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider text-center transition-all cursor-pointer ${(isCurrent && !hasPending) || isScheduled
                                                ? "bg-surface-container-high text-on-surface-variant cursor-not-allowed opacity-70"
                                                : "bg-primary text-on-primary hover:bg-primary-hover shadow-md shadow-primary/10"
                                                }`}
                                        >
                                            {isCurrent ? (hasPending ? "Zostań przy obecnym" : "Aktualnie wybrany") : isScheduled ? "Zaplanowany" : "Wybierz od odnowienia"}
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}

            {isConfirmCancelOpen && (
                <div className="fixed inset-0 z-50 bg-modal-backdrop backdrop-blur-sm flex p-3 sm:p-4 overflow-y-auto overscroll-contain animate-in fade-in duration-200">
                    <div className="m-auto bg-surface-container-low border border-surface-container-high rounded-2xl max-w-md w-full p-5 sm:p-6 text-on-surface shadow-2xl space-y-5 relative">
                        <div className="flex items-start gap-4">
                            <div className="w-10 h-10 rounded-xl bg-surface-container-high border border-outline-variant/20 flex items-center justify-center text-on-surface-variant shrink-0">
                                <CreditCard className="w-5 h-5 text-primary" />
                            </div>
                            <div>
                                <h3 className="font-headline font-bold text-base text-on-surface">
                                    Wyłączyć automatyczne odnawianie?
                                </h3>
                                <p className="text-xs text-on-surface-variant mt-2 leading-relaxed">
                                    Karta nie zostanie obciążona. Twój karnet pozostaje aktywny do{" "}
                                    <strong className="text-on-surface font-semibold">{formattedExpiresAt}</strong>.
                                    Kolejny miesiąc możesz opłacić ręcznie w dowolnym momencie.
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center justify-end gap-3 pt-3 border-t border-surface-container-high/60">
                            <button
                                type="button"
                                onClick={() => setIsConfirmCancelOpen(false)}
                                className="px-4 py-2 rounded-xl bg-surface-container-high text-xs font-semibold text-on-surface hover:bg-surface-bright transition-colors cursor-pointer"
                            >
                                Wróć
                            </button>
                            <button
                                type="button"
                                onClick={handleCancelSubscription}
                                disabled={isPending}
                                className="px-4 py-2 rounded-xl bg-surface-container-high hover:bg-danger-bg border border-outline-variant/20 hover:border-danger-border text-xs font-semibold text-danger-fg hover:text-danger-fg transition-colors cursor-pointer disabled:opacity-50"
                            >
                                {isPending ? "Wyłączanie..." : "Wyłącz odnawianie"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

        </div>
    );
}

/** „Pobierz potwierdzenie” dla płatności online bez zapisanego linku: pyta Stripe, otwiera potwierdzenie albo podpowiada e-mail. */
function ReceiptFetchButton({ transactionId }: { transactionId: string }) {
    const [state, setState] = useState<{ url?: string; error?: string } | null>(null);
    const [isPending, startTransition] = useTransition();
    if (state?.error) return <span className="text-xs text-on-surface-variant self-start sm:self-auto">{state.error}</span>;
    if (state?.url) {
        return (
            <a
                href={state.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-11 px-3 rounded-xl border border-surface-container-high text-xs font-bold text-on-surface inline-flex items-center gap-1.5 hover:border-primary/40 hover:text-primary self-start sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
                <FileText className="w-4 h-4" aria-hidden /> Otwórz potwierdzenie
                <span className="sr-only"> (otwiera się w nowej karcie)</span>
            </a>
        );
    }
    return (
        <button
            type="button"
            disabled={isPending}
            onClick={() =>
                startTransition(async () => {
                    const res = await getPaymentReceiptAction(transactionId);
                    setState(res);
                    if (res.url) window.open(res.url, "_blank", "noopener,noreferrer");
                })
            }
            className="min-h-11 px-3 rounded-xl border border-surface-container-high text-xs font-bold text-on-surface inline-flex items-center gap-1.5 hover:border-primary/40 hover:text-primary self-start sm:self-auto cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
            <FileText className="w-4 h-4" aria-hidden /> {isPending ? "Pobieranie…" : "Pobierz potwierdzenie"}
        </button>
    );
}
