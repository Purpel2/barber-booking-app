"use client";

import { VipBenefitPanel } from "./_components/VipBenefitPanel";
import { computeCheckoutTotals } from "@/lib/finance/checkout-totals";
import { useState, useTransition, useEffect, useMemo } from "react";
import { nearestTimes } from "@/lib/booking/rebook-week";
import { formatPLN } from "@/lib/format";
import { Spinner } from "@/lib/ui/Spinner";
import { Avatar } from "@/lib/ui/Avatar";
import { Modal } from "@/lib/ui/Modal";
import {
    Receipt,
    Scissors,
    Percent,
    Heart,
    CreditCard,
    Banknote,
    QrCode,
    Sparkles,
    CheckCircle2,
    Loader2,
    CalendarPlus,
    Split,
    Globe,
    ShieldAlert,
} from "lucide-react";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive";
import { updateAppointmentStatus } from "./actions";
import { notify } from "@/lib/ui/notify";
import type { PosPaymentType } from "@prisma/client";
import {
    getAppointmentCheckoutDetails,
    finalizeAppointmentCheckoutAction,
    getRebookOptionsAction,
    type AppointmentCheckoutDetails,
    type RebookOptionsResult,
} from "./checkout-actions";

const PAYMENT_METHODS: { method: PosPaymentType; label: string; icon: typeof CreditCard }[] = [
    { method: "CARD", label: "Karta", icon: CreditCard },
    { method: "CASH", label: "Gotówka", icon: Banknote },
    { method: "BLIK", label: "BLIK", icon: QrCode },
];

const EMPTY_SPLIT: Record<PosPaymentType, string> = { CARD: "", CASH: "", BLIK: "" };

function parseAmount(value: string): number {
    const n = Number(value.replace(",", "."));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

const WEEKDAY_SHORT = ["", "Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Nd"];
const shortDate = (k: string) => `${Number(k.slice(8, 10))}.${k.slice(5, 7)}`;
const toMinute = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

interface CheckoutModalProps {
    isOpen: boolean;
    reservationId: string;
    onClose: () => void;
    onSuccess: (trxNumber: string, totalAmount: number) => void;
    onReservationUpdated?: () => void;
}

/**
 * Kasa recepcji: rozliczenie rachunku wizyty — zarezerwowane usługi, rabat ręczny, napiwek,
 * płatność pojedyncza lub dzielona i rebooking. Kosmetyki nie są sprzedawane przez system.
 */
export function CheckoutModal({
    isOpen,
    reservationId,
    onClose,
    onSuccess,
    onReservationUpdated,
}: CheckoutModalProps) {
    const [details, setDetails] = useState<AppointmentCheckoutDetails | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isPending, startTransition] = useTransition();
    const [isNoShowConfirmOpen, setIsNoShowConfirmOpen] = useState(false);

    const [discountType, setDiscountType] = useState<"NONE" | "PERCENTAGE" | "FIXED">("NONE");
    const [discountValue, setDiscountValue] = useState<number>(0);

    const [tipAmount, setTipAmount] = useState<number>(0);
    const [customTip, setCustomTip] = useState<string>("");

    const [paymentType, setPaymentType] = useState<PosPaymentType>("CARD");
    const [isSplit, setIsSplit] = useState(false);
    const [splitAmounts, setSplitAmounts] = useState<Record<PosPaymentType, string>>(EMPTY_SPLIT);
    const [notes, setNotes] = useState("");

    const [rebookOptions, setRebookOptions] = useState<RebookOptionsResult | null>(null);
    const [rebookWeeks, setRebookWeeks] = useState<number | null>(null);
    const [rebookDate, setRebookDate] = useState<string | null>(null);
    const [rebookTime, setRebookTime] = useState<string | null>(null);
    const [showAllTimes, setShowAllTimes] = useState(false);

    useEffect(() => {
        if (!isOpen || !reservationId) return;

        let isMounted = true;

        getAppointmentCheckoutDetails(reservationId)
            .then((res) => {
                if (!isMounted) return;
                if (res.error || !res.data) {
                    notify.error(res.error || "Nie udało się załadować rachunku wizyty.");
                    onClose();
                } else {
                    setDetails(res.data);
                    getRebookOptionsAction(reservationId)
                        .then((r) => isMounted && setRebookOptions(r.data ?? { barberName: "", preferredTime: "", durationMinutes: 0, weeks: [] }))
                        .catch(() => isMounted && setRebookOptions({ barberName: "", preferredTime: "", durationMinutes: 0, weeks: [] }));
                }
            })
            .catch((err) => {
                if (isMounted) {
                    console.error("Błąd pobierania rachunku:", err);
                    notify.error("Wystąpił błąd podczas ładowania danych wizyty.");
                    onClose();
                }
            })
            .finally(() => {
                if (isMounted) setIsLoading(false);
            });

        return () => {
            isMounted = false;
        };
    }, [isOpen, reservationId, onClose]);

    const selectedWeek = useMemo(() => rebookOptions?.weeks.find((o) => o.weeks === rebookWeeks) ?? null, [rebookOptions, rebookWeeks]);
    const selectedDay = selectedWeek?.days.find((d) => d.date === rebookDate) ?? null;
    const selectedRebook = selectedDay && rebookTime ? { date: selectedDay.date, time: rebookTime, label: `${WEEKDAY_SHORT[selectedDay.weekday]} ${shortDate(selectedDay.date)}` } : null;

    if (!isOpen) return null;

    const servicesPrepaidOnline = Boolean(details?.servicesPrepaidOnline);

    const isChairScope = details?.checkoutScope === "CHAIR";

    const servicesListTotal = details?.reservation.services.reduce((acc, s) => acc + s.price, 0) || 0;
    const servicesSubtotal = details?.servicesDue ?? (servicesPrepaidOnline ? 0 : servicesListTotal);
    const totals = computeCheckoutTotals({
        servicesSubtotal,
        manual: { type: discountType, value: discountValue },
        tip: tipAmount,
    });
    const grossSubtotal = totals.servicesSubtotal;
    const computedDiscount = totals.discountAmount;
    const effectiveTip = totals.tip;
    const finalTotalAmount = totals.total;

    const splitLines = PAYMENT_METHODS.map(({ method }) => ({ method, amount: parseAmount(splitAmounts[method]) })).filter(
        (l) => l.amount > 0
    );
    const splitSum = Math.round(splitLines.reduce((acc, l) => acc + l.amount, 0) * 100) / 100;
    const splitRemaining = Math.round((finalTotalAmount - splitSum) * 100) / 100;
    const isPaymentValid = finalTotalAmount === 0 || !isSplit || Math.abs(splitRemaining) < 0.005;

    const fillRemaining = (method: PosPaymentType) => {
        const current = parseAmount(splitAmounts[method]);
        const next = Math.max(0, Math.round((current + splitRemaining) * 100) / 100);
        setSplitAmounts((prev) => ({ ...prev, [method]: next > 0 ? next.toFixed(2) : "" }));
    };

    const handleSelectRebook = (weeks: number | null) => {
        setRebookWeeks(weeks);
        const week = rebookOptions?.weeks.find((o) => o.weeks === weeks);
        const day = week?.days.find((d) => d.date === week.defaultDate);
        setRebookDate(day?.date ?? null);
        setRebookTime(day?.suggestedTime ?? null);
        setShowAllTimes(false);
    };
    const handleSelectRebookDay = (date: string) => {
        const day = selectedWeek?.days.find((d) => d.date === date);
        setRebookDate(date);
        setRebookTime(day?.suggestedTime ?? null);
        setShowAllTimes(false);
    };

    const handleFinalize = () => {
        if (!isPaymentValid) {
            notify.error(`Płatność dzielona się nie domyka: pozostało ${formatPLN(splitRemaining)}.`);
            return;
        }

        startTransition(async () => {
            const res = await finalizeAppointmentCheckoutAction({
                reservationId,
                discountType,
                discountValue,
                tipAmount: effectiveTip,
                payments: isSplit ? splitLines : [{ method: paymentType, amount: finalTotalAmount }],
                paymentMethod: "ON_SITE",
                notes: notes.trim() || undefined,
                rebook: selectedRebook ? { date: selectedRebook.date, time: selectedRebook.time } : null,
            });

            if (res.error) {
                notify.error(res.error);
            } else if (res.success && res.transactionNumber) {
                notify.success(`Wizyta rozliczona! Nr transakcji: ${res.transactionNumber}`);
                if (res.rebook?.success && selectedRebook) {
                    notify.success(`Kolejna wizyta: ${selectedRebook.label}, ${res.rebook.time}.`);
                } else if (res.rebook && !res.rebook.success) {
                    notify.error(`Rozliczono, ale nie umówiono kolejnej wizyty: ${res.rebook.error}`);
                }
                onSuccess(res.transactionNumber, res.totalAmount ?? finalTotalAmount);
                onClose();
            }
        });
    };

    const canMarkNoShow = details?.reservation.status === "CONFIRMED";
    const handleNoShow = async () => {
        const res = await updateAppointmentStatus(reservationId, "NO_SHOW");
        if (res.error) {
            notify.error(res.error);
            return;
        }
        notify.success("Odnotowano nieobecność. Klient dostał ostrzeżenie.");
        setIsNoShowConfirmOpen(false);
        onReservationUpdated?.();
        onClose();
    };

    const footerContent = details ? (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 w-full">
            <div className="flex items-center gap-4 text-xs tabular-nums w-full sm:w-auto justify-between sm:justify-start">
                <div>
                    <span className="text-on-surface-variant block text-xs uppercase font-sans">Suma brutto:</span>
                    <span className="text-on-surface font-bold">{formatPLN(grossSubtotal)}</span>
                </div>
                {computedDiscount > 0 && (
                    <div>
                        <span className="text-on-surface-variant block text-xs uppercase font-sans">Rabat:</span>
                        <span className="text-success-fg font-bold">-{formatPLN(computedDiscount)}</span>
                    </div>
                )}
                {effectiveTip > 0 && (
                    <div>
                        <span className="text-on-surface-variant block text-xs uppercase font-sans">Napiwek:</span>
                        <span className="text-danger-fg font-bold">+{formatPLN(effectiveTip)}</span>
                    </div>
                )}
                <div className="pl-2 border-l border-surface-container-high">
                    <span className="text-on-surface-variant block text-xs uppercase font-sans">Do zapłaty:</span>
                    <span className="text-lg font-headline font-bold text-primary">
                        {formatPLN(finalTotalAmount)}
                    </span>
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                {canMarkNoShow && (
                    <button
                        type="button"
                        onClick={() => setIsNoShowConfirmOpen(true)}
                        disabled={isPending}
                        className="min-h-11 px-3 py-2.5 mr-auto sm:mr-0 rounded-xl text-xs font-bold text-danger-fg hover:bg-danger/15 border border-danger-border flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                        <span>Nie przyszedł</span>
                    </button>
                )}
                <button
                    type="button"
                    onClick={onClose}
                    disabled={isPending}
                    className="px-4 py-2.5 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
                >
                    Wróć
                </button>
                <button
                    type="button"
                    onClick={handleFinalize}
                    disabled={isPending || !isPaymentValid || Boolean(details?.hasLegacyProductLines)}
                    className="min-h-11 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-on-primary text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-colors shadow-md shadow-primary/20 cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-container"
                >
                    {isPending ? (
                        <>
                            <Spinner size="sm" variant="current" />
                            <span>Zapisywanie transakcji...</span>
                        </>
                    ) : (
                        <>
                            <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
                            <span>Zatwierdź i rozlicz ({formatPLN(finalTotalAmount)})</span>
                        </>
                    )}
                </button>
            </div>
        </div>
    ) : null;

    return (
        <>
            <Modal guardUnsavedChanges
                isOpen={isOpen}
                onClose={onClose}
                title="Rozliczenie wizyty"
                subtitle={details ? `${details.reservation.user.fullName} · nr ${reservationId.slice(-6).toUpperCase()}` : `Wizyta nr ${reservationId.slice(-6).toUpperCase()}`}
                icon={<Receipt className="w-5 h-5 text-primary" />}
                size="workspace"
                footer={footerContent}
                closeOnClickOutside={!isPending}
                closeOnEsc={!isPending && !isNoShowConfirmOpen}
                bodyClassName="p-4 sm:p-6"
            >
                {isLoading ? (
                    <div className="py-20 flex flex-col items-center justify-center gap-3 text-on-surface-variant">
                        <Loader2 className="w-8 h-8 animate-spin text-primary" />
                        <span className="text-xs font-bold uppercase tracking-wider">Ładowanie rachunku...</span>
                    </div>
                ) : !details ? (
                    <div className="py-12 text-center text-danger-fg text-sm">
                        Nie udało się załadować danych rezerwacji.
                    </div>
                ) : (
                    <div className="flex flex-col gap-5 flex-1">
                        <div className="bg-surface-container-high/40 border border-surface-container-high rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                                <Avatar seed={details.reservation.user.id}
                                    src={details.reservation.user.avatarUrl}
                                    name={details.reservation.user.fullName}
                                    size="lg"
                                />
                                <div>
                                    <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant/70 block mb-0.5">
                                        Klient & Stanowisko
                                    </span>
                                    <div className="flex items-center gap-2">
                                        <span className="text-sm font-bold text-on-surface">{details.reservation.user.fullName}</span>
                                        {details.reservation.user.isVip && (
                                            <span className="px-2 py-0.5 rounded text-xs font-black bg-primary/20 text-primary border border-primary/40 flex items-center gap-1">
                                                <Sparkles className="w-3 h-3" />
                                                VIP
                                            </span>
                                        )}
                                    </div>
                                    <span className="text-xs text-on-surface-variant tabular-nums">
                                        {details.reservation.user.phone || details.reservation.user.email}
                                    </span>
                                </div>
                            </div>

                            <div className="text-right">
                                <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant/70 block mb-1">
                                    Barber
                                </span>
                                <span className="text-xs font-bold text-on-surface block">
                                    {details.reservation.barber.name} ({details.reservation.barber.role})
                                </span>
                            </div>
                        </div>

                        {details.reservation.user.isVip && !details.existingTransaction?.id && (
                            <VipBenefitPanel
                                reservationId={details.reservation.id}
                                onChanged={() =>
                                    getAppointmentCheckoutDetails(details.reservation.id).then((res) => {
                                        if (res.data) setDetails(res.data);
                                    })
                                }
                            />
                        )}

                        <div className="bg-surface-container-high/30 border border-surface-container-high rounded-2xl p-4">
                            <div className="flex items-center justify-between mb-3">
                                <div className="flex items-center gap-2">
                                    <Scissors className="w-4 h-4 text-primary" />
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">
                                        Usługi Fryzjerskie
                                    </h3>
                                </div>
                                <span className="text-xs font-bold text-primary tabular-nums">
                                    {formatPLN(servicesListTotal)}
                                </span>
                            </div>

                            {servicesPrepaidOnline && (
                                <p className="mb-3 flex items-center gap-2 text-xs text-success-fg">
                                    <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>
                                        {details.servicesDue > 0
                                            ? `Opłacono online ${formatPLN(details.prepaidOnlineAmount)} (${details.existingTransaction?.number}). Po zmianie usług do dopłaty ${formatPLN(details.servicesDue)} + napiwek.`
                                            : `Usługi opłacone online (${details.existingTransaction?.number}). Przy kasie rozliczasz tylko napiwek.`}
                                    </span>
                                </p>
                            )}

                            <div className="flex flex-col gap-2">
                                {details.reservation.services.map((s) => (
                                    <div
                                        key={s.id}
                                        className="flex items-center justify-between text-xs p-2 rounded-xl bg-surface-container-lowest/60 border border-surface-container-high/40"
                                    >
                                        <div className="flex items-center gap-2">
                                            <span className="font-bold text-on-surface">{s.name}</span>
                                            <span className="text-xs text-on-surface-variant">({s.duration} min)</span>
                                        </div>
                                        <span className="font-bold text-on-surface tabular-nums">{formatPLN(s.price)}</span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {details.hasLegacyProductLines && (
                            <p role="alert" className="text-xs text-warning-fg rounded-2xl border border-warning-border bg-warning-bg p-4">
                                Ten rachunek zawiera sprzedaż kosmetyków sprzed wyłączenia magazynu. Nie można go rozliczyć ponownie — skoryguj go zwrotem w Transakcjach.
                            </p>
                        )}

                        {isChairScope && (
                            <p className="text-xs text-on-surface-variant rounded-2xl border border-surface-container-high bg-surface-container-high/30 p-4">
                                Rozliczasz zarezerwowane usługi i napiwek. Rabaty nalicza recepcja.
                            </p>
                        )}
                        {!isChairScope && (
                            <>
                                <div className="bg-surface-container-high/30 border border-surface-container-high rounded-2xl p-4">
                                    <div className="flex items-center justify-between mb-3">
                                        <div className="flex items-center gap-2">
                                            <Percent className="w-4 h-4 text-primary" />
                                            <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">
                                                Rabat na Wizytę
                                            </h3>
                                        </div>
                                        {computedDiscount > 0 && (
                                            <span className="text-xs font-bold text-success-fg tabular-nums">
                                                -{formatPLN(computedDiscount)}
                                            </span>
                                        )}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2 mb-3">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setDiscountType("NONE");
                                                setDiscountValue(0);
                                            }}
                                            className={`min-h-11 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${discountType === "NONE"
                                                    ? "bg-primary text-background"
                                                    : "bg-surface-container-lowest text-on-surface-variant hover:text-on-surface border border-surface-container-high/60"
                                                }`}
                                        >
                                            Brak
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setDiscountType("PERCENTAGE");
                                                if (discountValue <= 0) setDiscountValue(10);
                                            }}
                                            className={`min-h-11 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${discountType === "PERCENTAGE"
                                                    ? "bg-primary text-background"
                                                    : "bg-surface-container-lowest text-on-surface-variant hover:text-on-surface border border-surface-container-high/60"
                                                }`}
                                        >
                                            Procentowy (%)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setDiscountType("FIXED");
                                                if (discountValue <= 0) setDiscountValue(20);
                                            }}
                                            className={`min-h-11 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${discountType === "FIXED"
                                                    ? "bg-primary text-background"
                                                    : "bg-surface-container-lowest text-on-surface-variant hover:text-on-surface border border-surface-container-high/60"
                                                }`}
                                        >
                                            Kwotowy (PLN)
                                        </button>

                                    </div>

                                    {discountType !== "NONE" && (
                                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-surface-container-high/40">
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs text-on-surface-variant">Wartość:</span>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    max={discountType === "PERCENTAGE" ? "100" : String(grossSubtotal)}
                                                    step={discountType === "PERCENTAGE" ? "1" : "5"}
                                                    value={discountValue || ""}
                                                    onChange={(e) => setDiscountValue(Math.max(0, Number(e.target.value)))}
                                                    className="w-20 bg-surface-container-lowest border border-surface-container-high/60 rounded-xl px-2.5 py-1 text-xs text-on-surface tabular-nums outline-none focus:border-primary text-center"
                                                />
                                                <span className="text-xs font-bold text-on-surface">
                                                    {discountType === "PERCENTAGE" ? "%" : "zł"}
                                                </span>
                                            </div>

                                            <div className="flex items-center gap-1.5 ml-auto">
                                                {discountType === "PERCENTAGE" ? (
                                                    [5, 10, 15, 20].map((val) => (
                                                        <button
                                                            key={val}
                                                            type="button"
                                                            onClick={() => setDiscountValue(val)}
                                                            className={`min-h-11 px-2 py-1 rounded-lg text-xs tabular-nums font-bold cursor-pointer ${discountValue === val
                                                                    ? "bg-primary text-background"
                                                                    : "bg-surface-container-lowest text-on-surface hover:bg-surface-container-high border border-surface-container-high/40"
                                                                }`}
                                                        >
                                                            {val}%
                                                        </button>
                                                    ))
                                                ) : (
                                                    [10, 20, 30, 50].map((val) => (
                                                        <button
                                                            key={val}
                                                            type="button"
                                                            onClick={() => setDiscountValue(val)}
                                                            className={`min-h-11 px-2 py-1 rounded-lg text-xs tabular-nums font-bold cursor-pointer ${discountValue === val
                                                                    ? "bg-primary text-background"
                                                                    : "bg-surface-container-lowest text-on-surface hover:bg-surface-container-high border border-surface-container-high/40"
                                                                }`}
                                                        >
                                                            {val} zł
                                                        </button>
                                                    ))
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>

                            </>
                        )}

                        <div className="bg-surface-container-high/30 border border-surface-container-high rounded-2xl p-4">
                            <div className="flex items-center justify-between mb-3">
                                <div className="flex items-center gap-2">
                                    <Heart className="w-4 h-4 text-danger-fg fill-danger/20" />
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">
                                        Napiwek dla Fryzjera ({details.reservation.barber.name})
                                    </h3>
                                </div>
                                {effectiveTip > 0 && (
                                    <span className="text-xs font-bold text-danger-fg tabular-nums">
                                        +{formatPLN(effectiveTip)}
                                    </span>
                                )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                {[0, 5, 10, 20].map((amount) => (
                                    <button
                                        key={amount}
                                        type="button"
                                        onClick={() => {
                                            setTipAmount(amount);
                                            setCustomTip("");
                                        }}
                                        className={`min-h-11 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${tipAmount === amount && !customTip
                                                ? "bg-primary text-background"
                                                : "bg-surface-container-lowest text-on-surface-variant hover:text-on-surface border border-surface-container-high/60"
                                            }`}
                                    >
                                        {amount === 0 ? "Brak" : `+${amount} zł`}
                                    </button>
                                ))}

                                <div className="flex items-center gap-1.5 ml-auto">
                                    <span className="text-xs text-on-surface-variant">Inna:</span>
                                    <input
                                        type="number"
                                        min="0"
                                        step="1"
                                        placeholder="0 zł"
                                        value={customTip}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setCustomTip(val);
                                            setTipAmount(Math.max(0, Number(val) || 0));
                                        }}
                                        className="w-20 bg-surface-container-lowest border border-surface-container-high/60 rounded-xl px-2.5 py-1 text-xs text-on-surface tabular-nums outline-none focus:border-primary text-center"
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="bg-surface-container-high/30 border border-surface-container-high rounded-2xl p-4">
                            <div className="flex items-center justify-between gap-2 mb-3">
                                <span className="text-xs font-bold uppercase tracking-wider text-on-surface">
                                    Forma Płatności na Miejscu
                                </span>
                                {finalTotalAmount > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsSplit((v) => !v);
                                            setSplitAmounts(EMPTY_SPLIT);
                                        }}
                                        aria-pressed={isSplit}
                                        className={`min-h-11 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${isSplit
                                                ? "bg-primary/15 border-primary text-primary"
                                                : "bg-surface-container-lowest border-surface-container-high text-on-surface-variant hover:text-on-surface"
                                            }`}
                                    >
                                        <Split className="w-4 h-4" aria-hidden="true" />
                                        <span>Podziel płatność</span>
                                    </button>
                                )}
                            </div>

                            {finalTotalAmount === 0 ? (
                                <p className="text-xs text-on-surface-variant mb-3">Brak kwoty do zapłaty.</p>
                            ) : !isSplit ? (
                                <div className="grid grid-cols-3 gap-2 mb-3">
                                    {PAYMENT_METHODS.map(({ method, label, icon: Icon }) => (
                                        <button
                                            key={method}
                                            type="button"
                                            onClick={() => setPaymentType(method)}
                                            aria-pressed={paymentType === method}
                                            className={`min-h-16 p-3 rounded-2xl border text-center flex flex-col items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${paymentType === method
                                                    ? "bg-primary/15 border-primary text-primary font-bold shadow-sm"
                                                    : "bg-surface-container-lowest border-surface-container-high text-on-surface-variant hover:text-on-surface"
                                                }`}
                                        >
                                            <Icon className="w-5 h-5" aria-hidden="true" />
                                            <span className="text-xs">{label}</span>
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <div className="flex flex-col gap-2 mb-3">
                                    {PAYMENT_METHODS.map(({ method, label, icon: Icon }) => (
                                        <div key={method} className="flex items-center gap-2">
                                            <label className="flex-1 flex items-center gap-2 min-h-11 px-3 rounded-xl bg-surface-container-lowest border border-surface-container-high focus-within:border-primary">
                                                <Icon className="w-4 h-4 text-on-surface-variant shrink-0" aria-hidden="true" />
                                                <span className="text-xs font-semibold text-on-surface w-16 shrink-0">{label}</span>
                                                <input
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={splitAmounts[method]}
                                                    onChange={(e) =>
                                                        setSplitAmounts((prev) => ({
                                                            ...prev,
                                                            [method]: e.target.value.replace(/[^\d.,]/g, ""),
                                                        }))
                                                    }
                                                    placeholder="0,00"
                                                    aria-label={`Kwota: ${label}`}
                                                    className="flex-1 min-w-0 bg-transparent text-sm tabular-nums text-on-surface text-right outline-none"
                                                />
                                                <span className="text-xs text-on-surface-variant">zł</span>
                                            </label>
                                            <button
                                                type="button"
                                                onClick={() => fillRemaining(method)}
                                                disabled={splitRemaining <= 0}
                                                className="min-h-11 px-3 rounded-xl text-xs font-bold bg-surface-container-lowest border border-surface-container-high text-on-surface-variant hover:text-on-surface disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                                aria-label={`Dopisz resztę kwoty do: ${label}`}
                                            >
                                                Reszta
                                            </button>
                                        </div>
                                    ))}
                                    <div
                                        className={`text-xs font-semibold text-right ${Math.abs(splitRemaining) < 0.005 ? "text-success-fg" : "text-danger-fg"
                                            }`}
                                        aria-live="polite"
                                    >
                                        {Math.abs(splitRemaining) < 0.005
                                            ? "Płatność domknięta"
                                            : splitRemaining > 0
                                                ? `Pozostało do rozliczenia: ${formatPLN(splitRemaining)}`
                                                : `Nadpłata: ${formatPLN(Math.abs(splitRemaining))}`}
                                    </div>
                                </div>
                            )}

                            <input
                                type="text"
                                placeholder="Uwagi do paragonu / transakcji (opcjonalnie)..."
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                className="w-full bg-surface-container-lowest border border-surface-container-high/60 rounded-xl px-3 py-2 text-xs text-on-surface outline-none focus:border-primary"
                            />
                        </div>

                        <div className="bg-surface-container-high/30 border border-surface-container-high rounded-2xl p-4">
                            <div className="flex items-center gap-2 mb-3">
                                <CalendarPlus className="w-4 h-4 text-primary" aria-hidden="true" />
                                <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">
                                    Następna wizyta ({details.reservation.barber.name}, te same usługi)
                                </h3>
                            </div>

                            {rebookOptions === null ? (
                                <Loader2 className="w-4 h-4 animate-spin text-primary" aria-label="Ładowanie terminów" />
                            ) : (
                                <>
                                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Termin kolejnej wizyty">
                                        <button
                                            type="button"
                                            role="radio"
                                            aria-checked={rebookWeeks === null}
                                            onClick={() => handleSelectRebook(null)}
                                            className={`min-h-11 px-3 rounded-xl text-xs font-bold border cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${rebookWeeks === null
                                                    ? "bg-primary text-on-primary border-primary"
                                                    : "bg-surface-container-lowest border-surface-container-high text-on-surface-variant hover:text-on-surface"
                                                }`}
                                        >
                                            Bez rezerwacji
                                        </button>
                                        {rebookOptions.weeks.map((o) => {
                                            const disabled = !o.defaultDate;
                                            const def = o.days.find((d) => d.date === o.defaultDate);
                                            return (
                                                <button
                                                    key={o.weeks}
                                                    type="button"
                                                    role="radio"
                                                    aria-checked={rebookWeeks === o.weeks}
                                                    onClick={() => handleSelectRebook(o.weeks)}
                                                    disabled={disabled}
                                                    title={disabled ? "Brak wolnych terminów w tym tygodniu" : undefined}
                                                    className={`min-h-11 px-3 rounded-xl text-xs font-bold border cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${rebookWeeks === o.weeks
                                                            ? "bg-primary text-on-primary border-primary"
                                                            : "bg-surface-container-lowest border-surface-container-high text-on-surface-variant hover:text-on-surface"
                                                        }`}
                                                >
                                                    +{o.weeks} tyg.{def ? ` · ${WEEKDAY_SHORT[def.weekday]} ${shortDate(def.date)}` : ""}
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {selectedWeek && (
                                        <div className="mt-3 pt-3 border-t border-surface-container-high/40 space-y-3">
                                            <div>
                                                <span className="text-xs text-on-surface-variant block mb-2">Dzień:</span>
                                                <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5" role="radiogroup" aria-label="Dzień kolejnej wizyty">
                                                    {selectedWeek.days.map((d) => {
                                                        const free = d.availableTimes.length;
                                                        const on = rebookDate === d.date;
                                                        return (
                                                            <button
                                                                key={d.date}
                                                                type="button"
                                                                role="radio"
                                                                aria-checked={on}
                                                                disabled={free === 0}
                                                                onClick={() => handleSelectRebookDay(d.date)}
                                                                title={free === 0 ? d.unavailableReason : undefined}
                                                                aria-label={`${WEEKDAY_SHORT[d.weekday]} ${shortDate(d.date)}: ${free > 0 ? `${free} wolnych godzin` : d.unavailableReason ?? "brak terminów"}`}
                                                                className={`min-h-13 px-1 rounded-xl border text-xs flex flex-col items-center justify-center cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${on ? "bg-primary/15 border-primary text-primary" : "bg-surface-container-lowest border-surface-container-high text-on-surface hover:border-primary/50"
                                                                    }`}
                                                            >
                                                                <span className="font-bold">{WEEKDAY_SHORT[d.weekday]} {shortDate(d.date)}</span>
                                                                <span className={`tabular-nums ${on ? "text-primary" : "text-on-surface-variant"}`}>{free > 0 ? `${free} wolnych` : "—"}</span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                            {selectedDay && (
                                                <div>
                                                    <span className="text-xs text-on-surface-variant block mb-2">
                                                        Godzina (ostatnio {rebookOptions.preferredTime}):
                                                    </span>
                                                    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Godzina kolejnej wizyty">
                                                        {(showAllTimes ? selectedDay.availableTimes : nearestTimes(selectedDay.availableTimes, toMinute(rebookOptions.preferredTime))).map((t) => (
                                                            <button
                                                                key={t}
                                                                type="button"
                                                                role="radio"
                                                                aria-checked={rebookTime === t}
                                                                onClick={() => setRebookTime(t)}
                                                                className={`min-h-11 min-w-16 px-2.5 rounded-xl text-xs tabular-nums font-bold border cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${rebookTime === t
                                                                        ? "bg-primary/15 border-primary text-primary"
                                                                        : "bg-surface-container-lowest border-surface-container-high text-on-surface hover:border-primary/50"
                                                                    }`}
                                                            >
                                                                {t}
                                                            </button>
                                                        ))}
                                                        {!showAllTimes && selectedDay.availableTimes.length > 8 && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setShowAllTimes(true)}
                                                                className="min-h-11 px-3 rounded-xl text-xs font-bold text-primary hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                                            >
                                                                Wszystkie ({selectedDay.availableTimes.length})
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                )}
            </Modal>
            {details && (
                <ConfirmDestructive
                    isOpen={isNoShowConfirmOpen}
                    onClose={() => setIsNoShowConfirmOpen(false)}
                    onConfirm={handleNoShow}
                    title="Klient nie przyszedł?"
                    description={`Wizyta ${details.reservation.user.fullName} zostanie zamknięta jako nieobecność (No-Show), bez rozliczenia. Klient dostanie ostrzeżenie za nieobecność. Cofniesz to w kalendarzu.`}
                    confirmButtonText="Oznacz nieobecność"
                />
            )}
        </>
    );
}
