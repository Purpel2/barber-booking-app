"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ReservationStatus } from "@prisma/client";
import { AppointmentSheet } from "@/app/admin/calendar/_components/AppointmentSheet";
import { CancelModal } from "@/app/admin/calendar/_components/CancelModal";
import { updateAppointmentNotes, updateAppointmentStatus, type CalendarAppointmentItem } from "@/app/admin/calendar/actions";
import { formatPLN } from "@/lib/format";
import { notify } from "@/lib/ui/notify";
import { getReservationSheetItemAction } from "../actions";

const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * Szczegóły wizyty poza kalendarzem (rejestr rezerwacji, karta klienta): ten sam AppointmentSheet,
 * odwołanie przez CancelModal z automatycznym zwrotem płatności; przeniesienie i rozliczenie w kalendarzu.
 */
export function ReservationDetailSheet({ reservationId, onClose, onChanged }: { reservationId: string | null; onClose: () => void; onChanged?: () => void }) {
    const router = useRouter();
    const [item, setItem] = useState<CalendarAppointmentItem | null>(null);
    const [loadedFor, setLoadedFor] = useState<string | null>(null);
    const [cancelTarget, setCancelTarget] = useState<CalendarAppointmentItem | null>(null);
    const [isPending, startTransition] = useTransition();

    if (reservationId !== loadedFor) {
        setLoadedFor(reservationId);
        setItem(null);
        setCancelTarget(null);
    }

    useEffect(() => {
        if (!reservationId) return;
        let alive = true;
        getReservationSheetItemAction(reservationId).then((res) => {
            if (!alive) return;
            if (!res) {
                notify.error("Rezerwacja nie istnieje.");
                onClose();
            } else setItem(res);
        });
        return () => {
            alive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reservationId]);

    const finish = () => {
        setCancelTarget(null);
        onClose();
        onChanged?.();
    };

    const changeStatus = (id: string, status: ReservationStatus, reason?: string) =>
        startTransition(async () => {
            const res = await updateAppointmentStatus(id, status, reason ? { cancellationReason: reason } : undefined);
            if (res.error) {
                notify.error(res.error);
                return;
            }
            notify.success(
                "refund" in res && res.refund?.status === "REFUNDED"
                    ? `Wizyta odwołana. Zwrócono ${formatPLN(res.refund.amount)} przez Stripe.`
                    : "refund" in res && res.refund?.status === "FAILED"
                      ? "Wizyta odwołana, ale zwrot Stripe się nie powiódł. Wykonaj go w Transakcjach."
                      : "Status wizyty zaktualizowany."
            );
            finish();
        });

    const openInCalendar = () => router.push(`/admin/calendar?date=${dayKey.format(item ? new Date(item.startTime) : new Date())}`);

    return (
        <>
            <AppointmentSheet
                appointment={cancelTarget ? null : item}
                onClose={onClose}
                onStatusChange={(id, status) => changeStatus(id, status)}
                onVipChanged={() => {
                    if (!reservationId) return;
                    getReservationSheetItemAction(reservationId).then((res) => res && setItem(res));
                    onChanged?.();
                }}
                onOpenCancel={(apt) => setCancelTarget(apt)}
                onOpenReschedule={openInCalendar}
                onOpenCheckout={openInCalendar}
                onSaveNotes={async (id, notes) => {
                    const res = await updateAppointmentNotes(id, notes);
                    if (res.error) notify.error(res.error);
                    else {
                        notify.success("Notatka wewnętrzna zapisana.");
                        setItem((prev) => (prev ? { ...prev, internalNotes: notes } : null));
                    }
                }}
                isPending={isPending}
            />
            <CancelModal
                isOpen={Boolean(cancelTarget)}
                appointment={cancelTarget}
                onClose={() => setCancelTarget(null)}
                onConfirm={(id, reason) => changeStatus(id, "CANCELLED", reason)}
                isPending={isPending}
            />
        </>
    );
}
