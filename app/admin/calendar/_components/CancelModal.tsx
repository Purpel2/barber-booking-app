"use client";

import React, { useState } from "react";
import { Modal } from "@/app/admin/_kit/ui";
import { AlertTriangle } from "lucide-react";
import type { CalendarAppointmentItem } from "./types";
import { ReasonPicker } from "@/lib/ui/ReasonPicker";
import { CANCEL_REASONS, reasonText, type ReasonValue } from "@/lib/ui/reason";
import { btnDanger } from "@/lib/ui/buttons";

interface CancelModalProps {
    isOpen: boolean;
    appointment: CalendarAppointmentItem | null;
    onClose: () => void;
    onConfirm: (appointmentId: string, reason: string) => void;
    isPending?: boolean;
}

/** Okno odwołania wizyty z wyborem powodu (lista lub własny opis). */
export function CancelModal({
    isOpen,
    appointment,
    onClose,
    onConfirm,
    isPending = false,
}: CancelModalProps) {
    const [reason, setReason] = useState<ReasonValue>({ choice: CANCEL_REASONS[0], custom: "" });
    const text = reasonText(reason);

    if (!appointment) return null;

    const handleConfirm = (e: React.FormEvent) => {
        e.preventDefault();
        if (!text) return;
        onConfirm(appointment.id, text);
    };

    return (
        <Modal guardUnsavedChanges
            isOpen={isOpen}
            onClose={onClose}
            title="Odwołaj Wizytę Klienta"
            description={`Rezerwacja dla ${appointment.user.fullName}`}
            icon={<AlertTriangle className="w-5 h-5 text-danger" />}
            size="md"
        >
            <form onSubmit={handleConfirm} className="flex flex-col gap-4">
                <div className="p-3.5 rounded-xl bg-danger/10 border border-danger/30 text-xs text-on-surface">
                    Odwołanie rezerwacji zwolni termin w kalendarzu salonu i zaktualizuje status rezerwacji.
                    {appointment.paymentMethod === "ONLINE" && appointment.paymentStatus === "PAID" && (
                        <strong className="block mt-1">Płatność online zostanie automatycznie zwrócona w całości (Stripe), a klient dostanie powiadomienie.</strong>
                    )}
                </div>

                <ReasonPicker
                    id="cancel"
                    label="Powód odwołania wizyty *"
                    options={CANCEL_REASONS}
                    value={reason}
                    onChange={setReason}
                    visibleToClient
                />

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-surface-container-high/60 mt-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2.5 rounded-xl text-xs font-bold text-on-surface-variant hover:text-on-surface cursor-pointer"
                    >
                        Wróć
                    </button>
                    <button
                        type="submit"
                        disabled={isPending || !text}
                        className={btnDanger()}
                    >
                        {isPending ? "Odwoływanie..." : "Potwierdź Odwołanie"}
                    </button>
                </div>
            </form>
        </Modal>
    );
}
