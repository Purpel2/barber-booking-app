"use client";

import { useEffect, useRef, useState } from "react";
import type { PosPaymentType } from "@prisma/client";
import { computeCheckoutTotals, type CheckoutTotals } from "@/lib/finance/checkout-totals";
import { finalizeAppointmentCheckoutAction, getAppointmentCheckoutDetails, type AppointmentCheckoutDetails } from "@/app/admin/calendar/checkout-actions";

export interface ChairCheckoutState {
    details: AppointmentCheckoutDetails | null;
    loadError: string | null;
    method: PosPaymentType;
    setMethod: (m: PosPaymentType) => void;
    tip: number;
    setTip: (n: number) => void;
    totals: CheckoutTotals | null;
    submitting: boolean;
    submit: () => Promise<{ ok: true; transactionNumber?: string; total: number } | { ok: false; error: string; busy?: boolean }>;
}

/**
 * Kasa przy fotelu: zarezerwowane usługi, napiwek i forma płatności.
 * Sumy liczy computeCheckoutTotals, ta sama funkcja co na serwerze i w kasie recepcji.
 * Serwer sprawdza własność wizyty i zakres „przy fotelu” (bez rabatu ręcznego).
 */
export function useChairCheckout(reservationId: string): ChairCheckoutState {
    const [loaded, setLoaded] = useState<{ id: string; details: AppointmentCheckoutDetails | null; error: string | null } | null>(null);
    const [method, setMethod] = useState<PosPaymentType>("CARD");
    const [tip, setTipState] = useState(0);
    const [submitting, setSubmitting] = useState(false);
    const inFlight = useRef(false);

    useEffect(() => {
        let alive = true;
        getAppointmentCheckoutDetails(reservationId)
            .then((res) => {
                if (!alive) return;
                setLoaded({ id: reservationId, details: res.data ?? null, error: res.error ?? (res.data ? null : "Nie udało się wczytać rachunku.") });
                const prev = res.data?.existingTransaction;
                if (prev) {
                    setTipState(prev.tipAmount);
                    if (prev.paymentType === "CASH" || prev.paymentType === "CARD" || prev.paymentType === "BLIK") setMethod(prev.paymentType);
                }
            })
            .catch(() => alive && setLoaded({ id: reservationId, details: null, error: "Brak połączenia — spróbuj ponownie." }));
        return () => {
            alive = false;
        };
    }, [reservationId]);

    const current = loaded?.id === reservationId ? loaded : null;
    const details = current?.details ?? null;

    const totals = details
        ? computeCheckoutTotals({
              servicesSubtotal: details.servicesDue,
              manual: { type: "NONE", value: 0 },
              tip,
          })
        : null;

    const submit: ChairCheckoutState["submit"] = async () => {
        if (!details || !totals) return { ok: false, error: "Rachunek nie jest gotowy." };
        if (inFlight.current) return { ok: false, error: "", busy: true };
        inFlight.current = true;
        setSubmitting(true);
        try {
            const res = await finalizeAppointmentCheckoutAction({
                reservationId,
                discountType: "NONE",
                discountValue: 0,
                tipAmount: totals.tip,
                payments: totals.total > 0 ? [{ method, amount: totals.total }] : [],
                paymentType: method,
            });
            if (res.error || !res.success) return { ok: false, error: res.error || "Nie udało się rozliczyć wizyty." };
            return { ok: true, transactionNumber: res.transactionNumber, total: res.totalAmount ?? totals.total };
        } catch {
            return { ok: false, error: "Brak połączenia — rozliczenie nie zostało zapisane." };
        } finally {
            inFlight.current = false;
            setSubmitting(false);
        }
    };

    return {
        details,
        loadError: current?.error ?? null,
        method,
        setMethod,
        tip,
        setTip: (n) => setTipState(Math.max(0, Math.round(n * 100) / 100)),
        totals,
        submitting,
        submit,
    };
}
