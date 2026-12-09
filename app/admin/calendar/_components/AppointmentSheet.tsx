"use client";

import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import React, { useState } from "react";
import Link from "next/link";
import { Sheet } from "@/app/admin/_kit/ui";
import { Avatar } from "@/lib/ui/Avatar";
import { formatPLN } from "@/lib/format";
import { format } from "date-fns";
import {
    CalendarDays,
    Clock,
    Phone,
    Mail,
    FileText,
    X,
    ShieldAlert,
    Sparkles,
    Scissors,
    Receipt,
    ArrowRightLeft,
    Play,
    ListPlus,
    UserRound,
} from "lucide-react";
import type { CalendarAppointmentItem } from "./types";
import { VipBenefitPanel } from "./VipBenefitPanel";
import type { ReservationStatus } from "@prisma/client";
import { btnDanger } from "@/lib/ui/buttons";

interface AppointmentSheetProps {
    appointment: CalendarAppointmentItem | null;
    onClose: () => void;
    onStatusChange: (appointmentId: string, newStatus: ReservationStatus) => void;
    onOpenCancel: (apt: CalendarAppointmentItem) => void;
    onOpenReschedule: (apt: CalendarAppointmentItem) => void;
    onOpenCheckout: (appointmentId: string) => void;
    onOpenChangeServices?: (appointmentId: string) => void;
    onSaveNotes: (appointmentId: string, notes: string) => Promise<void>;
    isPending?: boolean;
    onVipChanged?: () => void;
}

/** Boczny panel szczegółów wizyty: klient, usługi, płatność, akcje (start, rozliczenie, przełożenie, nieobecność, odwołanie) i notatki. */
export function AppointmentSheet(props: AppointmentSheetProps) {
    if (!props.appointment) return null;

    return (
        <Sheet
            isOpen={Boolean(props.appointment)}
            onClose={props.onClose}
            side="right"
            size="lg"
            title="Szczegóły Wizyty w Salonie"
            description={`Rezerwacja #${props.appointment.id.slice(-6).toUpperCase()}`}
            icon={<CalendarDays className="w-5 h-5 text-primary" />}
        >
            <AppointmentSheetContent
                key={props.appointment.id}
                {...props}
                appointment={props.appointment}
            />
        </Sheet>
    );
}

interface AppointmentSheetContentProps extends AppointmentSheetProps {
    appointment: CalendarAppointmentItem;
}

function AppointmentSheetContent({
    appointment,
    onStatusChange,
    onOpenCancel,
    onOpenReschedule,
    onOpenCheckout,
    onOpenChangeServices,
    onSaveNotes,
    isPending = false,
    onVipChanged,
}: AppointmentSheetContentProps) {
    const [notes, setNotes] = useState(appointment.internalNotes || "");
    const [isSavingNotes, setIsSavingNotes] = useState(false);

    const aptStart = new Date(appointment.startTime);
    const aptEnd = new Date(appointment.endTime);
    const isCancelled = appointment.status === "CANCELLED";
    const isNoShow = appointment.status === "NO_SHOW";
    const isPaid = appointment.paymentStatus === "PAID";

    const handleNotesSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSavingNotes(true);
        await onSaveNotes(appointment.id, notes);
        setIsSavingNotes(false);
    };

    return (
        <div className="flex flex-col gap-6">
            <div className="p-4 rounded-2xl bg-surface-container-high/40 border border-surface-container-high flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                    <Avatar seed={appointment.user.id}
                        src={appointment.user.avatarUrl}
                        name={appointment.user.fullName}
                        size="lg"
                    />
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <Link
                                href={`/admin/users/${appointment.user.id}`}
                                className="font-bold text-sm text-on-surface truncate hover:text-primary hover:underline underline-offset-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                                data-testid="appointment-client-name-link"
                            >
                                {appointment.user.fullName}
                            </Link>
                            {appointment.user.isVip && (
                                <span className="px-2 py-0.5 rounded text-xs font-black uppercase tracking-wider bg-primary text-on-primary flex items-center gap-1 shadow-xs">
                                    <Sparkles className="w-3 h-3" /> VIP
                                </span>
                            )}
                            {appointment.user.isGuest && (
                                <span className="px-2 py-0.5 rounded text-xs font-bold bg-info/20 text-info-fg border border-info-border">
                                    Walk-in
                                </span>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-on-surface-variant mt-1 tabular-nums">
                            <a
                                href={`tel:${appointment.user.phone}`}
                                className="flex items-center gap-1 hover:text-primary transition-colors"
                            >
                                <Phone className="w-3.5 h-3.5 text-primary" />
                                <span>{appointment.user.phone}</span>
                            </a>
                            {appointment.user.email && (
                                <a
                                    href={`mailto:${appointment.user.email}`}
                                    className="hidden sm:flex items-center gap-1 hover:text-primary transition-colors truncate max-w-xs"
                                >
                                    <Mail className="w-3.5 h-3.5 text-primary" />
                                    <span>{appointment.user.email}</span>
                                </a>
                            )}
                            <Link
                                href={`/admin/users/${appointment.user.id}`}
                                data-testid="appointment-client-profile"
                                className="inline-flex items-center gap-1 min-h-11 sm:min-h-0 font-bold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                            >
                                <UserRound className="w-3.5 h-3.5" aria-hidden /> Profil klienta
                            </Link>
                        </div>
                    </div>
                </div>

                {appointment.user.noShowCount > 0 && (
                    <StatusBadge tone="danger" className="shrink-0 tabular-nums">Nieobecności: {appointment.user.noShowCount}</StatusBadge>
                )}
            </div>

            {appointment.user.isVip && <VipBenefitPanel reservationId={appointment.id} onChanged={onVipChanged} />}

            <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-surface-container-high/30 border border-surface-container-high">
                    <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant block mb-1">
                        Termin & Godzina
                    </span>
                    <div className="flex items-center gap-2 tabular-nums font-bold text-xs sm:text-sm text-primary">
                        <Clock className="w-4 h-4 shrink-0" />
                        <span>{format(aptStart, "dd.MM.yyyy, HH:mm")} – {format(aptEnd, "HH:mm")}</span>
                    </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-surface-container-high/30 border border-surface-container-high">
                    <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant block mb-1">
                        Barber
                    </span>
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-on-surface truncate">
                        <Scissors className="w-4 h-4 text-primary shrink-0" />
                        <span className="truncate">{appointment.barber.name}</span>
                    </div>
                </div>
            </div>

            <div className="p-4 rounded-2xl bg-surface-container-high/30 border border-surface-container-high">
                <div className="flex items-center justify-between mb-3 pb-2 border-b border-surface-container-high/60">
                    <span className="text-xs font-bold uppercase tracking-wider text-on-surface">
                        Wybrane Zabiegi ({appointment.services.length})
                    </span>
                    <span className="tabular-nums font-black text-sm text-primary">
                        {formatPLN(appointment.totalPrice)}
                    </span>
                </div>

                <div className="flex flex-col gap-2">
                    {appointment.services.map((svc, idx) => (
                        <div key={idx} className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2">
                                <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                                <span className="font-semibold text-on-surface">{svc.name}</span>
                                <span className="text-xs text-on-surface-variant">({svc.duration} min)</span>
                            </div>
                            <span className="tabular-nums font-bold text-on-surface">{formatPLN(svc.price)}</span>
                        </div>
                    ))}
                </div>

                <div className="flex items-center justify-between pt-3 mt-3 border-t border-surface-container-high/60 text-xs">
                    <span className="text-on-surface-variant">Status Płatności:</span>
                    <span
                        className={`px-2.5 py-1 rounded-full text-xs font-bold ${isPaid
                                ? "bg-success-bg text-success-fg border border-success-border"
                                : "bg-warning-bg text-warning-fg border border-warning-border"
                            }`}
                    >
                        {isPaid ? "✓ Opłacone (Kasa/Online)" : "Nierozliczone (Wizyta w toku)"}
                    </span>
                </div>
            </div>

            <div className="flex flex-col gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    Zarządzanie Wizytą:
                </span>

                <div className="grid grid-cols-2 gap-2.5">
                    {(appointment.status === "CONFIRMED" || appointment.status === "IN_PROGRESS") && (
                        <button
                            type="button"
                            onClick={() => onOpenCheckout(appointment.id)}
                            className="min-h-11 p-3 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-md shadow-primary/20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <Receipt className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                            <span>Rozlicz</span>
                        </button>
                    )}

                    {onOpenChangeServices && (appointment.status === "CONFIRMED" || appointment.status === "IN_PROGRESS") && (
                        <button
                            type="button"
                            onClick={() => onOpenChangeServices(appointment.id)}
                            className="min-h-11 p-3 rounded-xl bg-surface-container hover:bg-surface-container-high border border-surface-container-high text-on-surface font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <ListPlus className="w-4 h-4 text-primary" aria-hidden="true" />
                            <span>Zmień usługi</span>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => onOpenReschedule(appointment)}
                        className="p-3 rounded-xl bg-surface-container hover:bg-surface-container-high border border-surface-container-high text-on-surface font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                        <ArrowRightLeft className="w-4 h-4 text-primary" />
                        <span>Przełóż Wizytę</span>
                    </button>

                    {appointment.status === "CONFIRMED" && (
                        <button
                            type="button"
                            disabled={isPending}
                            onClick={() => onStatusChange(appointment.id, "IN_PROGRESS")}
                            className="min-h-11 p-3 rounded-xl bg-success-bg hover:bg-success/25 border border-success-border text-success-fg font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                            <span>Klient na fotelu</span>
                        </button>
                    )}

                    {!isCancelled && !isNoShow && (
                        <button
                            type="button"
                            disabled={isPending}
                            onClick={() => onStatusChange(appointment.id, "NO_SHOW")}
                            className="p-3 rounded-xl bg-danger-bg hover:bg-danger/25 border border-danger-border text-danger-fg font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                            <ShieldAlert className="w-4 h-4" />
                            <span>No-Show (Ostrzeżenie)</span>
                        </button>
                    )}

                    {!isCancelled && (
                        <button
                            type="button"
                            onClick={() => onOpenCancel(appointment)}
                            className={`col-span-2 ${btnDanger()}`}
                        >
                            <X className="w-4 h-4" />
                            <span>Odwołaj wizytę</span>
                        </button>
                    )}
                </div>
            </div>

            <form onSubmit={handleNotesSubmit} className="flex flex-col gap-2 pt-2 border-t border-surface-container-high/60">
                <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-primary" />
                    <span>Notatki Wewnętrzne (Widoczne tylko dla personelu)</span>
                </label>
                <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                    placeholder="np. Preferuje mocniejsze cieniowanie boków, kawa z mlekiem..."
                    className="w-full bg-surface-container-lowest border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl p-3 outline-none transition-colors"
                />
                <div className="flex justify-end">
                    <button
                        type="submit"
                        disabled={isSavingNotes}
                        className="min-h-11 px-4 py-2 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                    >
                        {isSavingNotes ? "Zapisywanie..." : "Zapisz Notatkę"}
                    </button>
                </div>
            </form>
        </div>
    );
}
