"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cancelReservation, previewCancellationAction } from "../actions";
import { XCircle, Loader2 } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { BTN_ROW_GHOST, btnDanger } from "@/lib/ui/buttons";

interface CancelButtonProps {
    reservationId: string;
    paidOnline?: boolean;
}

/**
 * Komponent CancelButton umożliwia użytkownikowi odwołanie wizyty.
 * Reaguje wyłącznie na hover bezpośrednio na przycisk (a nie na cały kafelek wizyty).
 * Posiada czytelną ikonę anulowania (XCircle) oraz potwierdzenie inline.
 * @param reservationId - Identyfikator rezerwacji, którą użytkownik chce odwołać.
 * @returns - Komponent przycisku odwołania wizyty.
 */
export default function CancelButton({ reservationId, paidOnline = false }: CancelButtonProps) {
    const [isConfirming, setIsConfirming] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();
    const [preview, setPreview] = useState<{ notice: string | null; paidOnline: boolean } | null>(null);
    const router = useRouter();

    const openConfirm = () => {
        setErrorMessage(null);
        setIsConfirming(true);
        setPreview(null);
        previewCancellationAction(reservationId)
            .then((res) => setPreview(res.success ? { notice: res.notice ?? null, paidOnline: Boolean(res.paidOnline) } : null))
            .catch(() => setPreview(null));
    };

    const handleConfirmCancel = () => {
        setErrorMessage(null);
        startTransition(async () => {
            const res = await cancelReservation(reservationId);
            if (!res.success) {
                setErrorMessage(res.message || "Wystąpił błąd podczas odwoływania.");
                setIsConfirming(false);
            } else {
                setIsConfirming(false);
                notify.success(res.message);
                router.refresh();
            }
        });
    };

    if (isConfirming) {
        return (
            <div className="inline-flex items-center gap-2 flex-wrap">
                <span className="text-xs text-on-surface-variant font-medium">
                    Na pewno odwołać wizytę?
                    {(preview?.paidOnline ?? paidOnline) && <span className="block text-on-surface">Płatność online zwrócimy automatycznie w całości.</span>}
                    {preview?.notice && <span role="status" className="block text-warning-fg">{preview.notice}</span>}
                </span>
                <button
                    type="button"
                    onClick={handleConfirmCancel}
                    disabled={isPending}
                    className={btnDanger("row")}
                >
                    {isPending ? (
                        <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Odwoływanie...</span>
                        </>
                    ) : (
                        <>
                            <XCircle className="w-4 h-4" aria-hidden />
                            <span>Tak, odwołaj</span>
                        </>
                    )}
                </button>
                <button
                    type="button"
                    onClick={() => {
                        setIsConfirming(false);
                        setErrorMessage(null);
                    }}
                    disabled={isPending}
                    className={BTN_ROW_GHOST}
                >
                    Wróć
                </button>
            </div>
        );
    }

    return (
        <div className="flex flex-col items-start gap-1">
            <button
                type="button"
                onClick={openConfirm}
                disabled={isPending}
                className={btnDanger("row")}
            >
                <XCircle className="w-4 h-4" aria-hidden />
                <span>Odwołaj wizytę</span>
            </button>
            {errorMessage && (
                <span role="alert" className="text-xs text-danger-fg font-medium">
                    {errorMessage}
                </span>
            )}
        </div>
    );
}
