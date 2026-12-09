"use client";

import { useState, useTransition, useEffect, useCallback, useRef } from "react";
import { useLiveRefresh } from "@/lib/ui/use-live-refresh";
import { PageHeader } from "@/app/admin/_kit/ui";
import { notify } from "@/lib/ui/notify";
import type { WalkInPrefill } from "@/lib/calendar/walkin-prefill";
import { format, addDays, subDays, addMonths, subMonths } from "date-fns";
import type { ReservationStatus } from "@prisma/client";
import type {
    CalendarSalonData,
    CalendarAppointmentItem,
    CalendarView,
    ColorMode,
} from "./_components/types";
import { CalendarToolbar } from "./_components/CalendarToolbar";
import { CalendarLegend } from "./_components/CalendarLegend";
import { DayGrid } from "./_components/DayGrid";
import { MobileAgenda } from "./_components/MobileAgenda";
import { WeekGrid } from "./_components/WeekGrid";
import { MonthGrid } from "./_components/MonthGrid";
import { QuickAddMenu } from "./_components/QuickAddMenu";
import { AppointmentSheet } from "./_components/AppointmentSheet";
import { NewAppointmentModal } from "./_components/NewAppointmentModal";
import { TimeSlotBlockModal } from "./_components/TimeSlotBlockModal";
import { ChangeServicesModal } from "./_components/ChangeServicesModal";
import { ShortcutsModal } from "./_components/ShortcutsModal";
import { CancelModal } from "./_components/CancelModal";
import { RescheduleModal } from "./RescheduleModal";
import { CheckoutModal } from "./CheckoutModal";
import { WalkInModal } from "./_components/WalkInModal";
import { CashDrawerModal } from "./_components/CashDrawerModal";
import { WaitlistSheet } from "./_components/WaitlistSheet";
import type { AppointmentQuickAction } from "./_components/AppointmentQuickActions";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive";
import { requestNavBadgesRefresh } from "@/lib/admin/nav-badges";
import { CALENDAR_QUICK_ACTION_EVENT, parseCalendarQuickAction, type CalendarQuickAction } from "@/lib/admin/command-palette";
import {
    getCalendarSalonData,
    updateAppointmentStatus,
    updateAppointmentNotes,
    markBarberRunningLateAction,
    searchCalendarAppointmentsAction,
    getDayWaitlistAction,
    type DayWaitlistItem,
    type CalendarSearchHit,
} from "./actions";

interface CalendarClientProps {
    initialData: CalendarSalonData;
    walkInPrefill?: WalkInPrefill | null;
    initialAction?: CalendarQuickAction | null;
}

/**
 * Główny, zmodularyzowany klient kalendarza salonu Fresh Cut.
 * Obsługuje siatki dnia/tygodnia/miesiąca, agendę mobilną, tryby kolorowania,
 * linię bieżącego czasu, skróty klawiszowe oraz szybkie akcje (rezerwacja / blokada / kasa POS).
 */
export default function CalendarClient({ initialData, walkInPrefill = null, initialAction = null }: CalendarClientProps) {
    const [data, setData] = useState<CalendarSalonData>(initialData);
    const [currentDate, setCurrentDate] = useState<string>(initialData.selectedDate);
    const [selectedView, setSelectedView] = useState<CalendarView>(initialData.view || "day");
    const [selectedBarberId, setSelectedBarberId] = useState<string>("all");
    const [colorMode, setColorMode] = useState<ColorMode>("status");

    const [selectedAppointment, setSelectedAppointment] = useState<CalendarAppointmentItem | null>(null);

    const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
    const [isBlockModalOpen, setIsBlockModalOpen] = useState(initialAction === "block");
    const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
    const [appointmentToCancel, setAppointmentToCancel] = useState<CalendarAppointmentItem | null>(null);

    const [isNewModalOpen, setIsNewModalOpen] = useState(Boolean(walkInPrefill) || initialAction === "new");
    const [changeServicesId, setChangeServicesId] = useState<string | null>(null);
    const [newModalDate, setNewModalDate] = useState(walkInPrefill?.date ?? initialData.selectedDate);
    const [newModalPrefill, setNewModalPrefill] = useState<WalkInPrefill | null>(walkInPrefill);
    useEffect(() => {
        if (walkInPrefill) window.history.replaceState(null, "", `/admin/calendar?date=${walkInPrefill.date}`);
    }, [walkInPrefill]);
    const [newModalTime, setNewModalTime] = useState("09:00");
    const [newModalBarberId, setNewModalBarberId] = useState(initialAction === "new" ? initialData.barbers[0]?.id ?? "" : "");
    const [newModalOutOfHours, setNewModalOutOfHours] = useState(false);

    const [isWalkInOpen, setIsWalkInOpen] = useState(initialAction === "walkin");
    const [isCashDrawerOpen, setIsCashDrawerOpen] = useState(false);

    const [lateBarberId, setLateBarberId] = useState<string | null>(null);
    const [waitlist, setWaitlist] = useState<DayWaitlistItem[]>([]);
    const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);

    const [isRescheduleOpen, setIsRescheduleOpen] = useState(false);
    const [appointmentToReschedule, setAppointmentToReschedule] = useState<CalendarAppointmentItem | null>(null);
    const [rescheduleTargetBarberId, setRescheduleTargetBarberId] = useState("");
    const [rescheduleTargetDate, setRescheduleTargetDate] = useState("");
    const [rescheduleTargetTime, setRescheduleTargetTime] = useState("");

    const [checkoutAppointmentId, setCheckoutAppointmentId] = useState<string | null>(null);

    const [isPending, startTransition] = useTransition();

    const [isDragging, setIsDragging] = useState(false);
    useEffect(() => {
        const start = () => setIsDragging(true);
        const end = () => setIsDragging(false);
        document.addEventListener("dragstart", start);
        document.addEventListener("dragend", end);
        document.addEventListener("drop", end);
        return () => {
            document.removeEventListener("dragstart", start);
            document.removeEventListener("dragend", end);
            document.removeEventListener("drop", end);
        };
    }, []);
    const isInteracting =
        isDragging ||
        Boolean(selectedAppointment) ||
        isShortcutsOpen ||
        isBlockModalOpen ||
        isCancelModalOpen ||
        isNewModalOpen ||
        isWalkInOpen ||
        isCashDrawerOpen ||
        isWaitlistOpen ||
        isRescheduleOpen ||
        Boolean(checkoutAppointmentId) ||
        Boolean(lateBarberId);

    const viewParamsRef = useRef({ date: currentDate, view: selectedView, barberId: selectedBarberId });
    useEffect(() => {
        viewParamsRef.current = { date: currentDate, view: selectedView, barberId: selectedBarberId };
    }, [currentDate, selectedView, selectedBarberId]);

    const live = useLiveRefresh<{ params: string; result: CalendarSalonData }>({
        key: "admin-calendar",
        initialSyncedAt: initialData.fetchedAt,
        enabled: !isInteracting,
        load: async () => {
            const p = viewParamsRef.current;
            const result = await getCalendarSalonData(p.date, p.view, p.barberId === "all" ? undefined : p.barberId);
            return { params: JSON.stringify(p), result };
        },
        onData: ({ params, result }) => {
            if (params === JSON.stringify(viewParamsRef.current)) setData(result);
        },
    });

    const loadCalendar = useCallback((dateStr: string, view: CalendarView, barberId?: string) => {
        startTransition(async () => {
            const result = await getCalendarSalonData(
                dateStr,
                view,
                barberId === "all" ? undefined : barberId
            );
            setData(result);
            setCurrentDate(dateStr);
            setSelectedView(view);
        });
    }, []);

    const handlePrevPeriod = useCallback(() => {
        if (selectedView === "month") {
            const prev = format(subMonths(new Date(currentDate), 1), "yyyy-MM-dd");
            loadCalendar(prev, selectedView, selectedBarberId);
        } else if (selectedView === "week") {
            const prev = format(subDays(new Date(currentDate), 7), "yyyy-MM-dd");
            loadCalendar(prev, selectedView, selectedBarberId);
        } else {
            const prev = format(subDays(new Date(currentDate), 1), "yyyy-MM-dd");
            loadCalendar(prev, selectedView, selectedBarberId);
        }
    }, [currentDate, selectedView, selectedBarberId, loadCalendar]);

    const handleNextPeriod = useCallback(() => {
        if (selectedView === "month") {
            const next = format(addMonths(new Date(currentDate), 1), "yyyy-MM-dd");
            loadCalendar(next, selectedView, selectedBarberId);
        } else if (selectedView === "week") {
            const next = format(addDays(new Date(currentDate), 7), "yyyy-MM-dd");
            loadCalendar(next, selectedView, selectedBarberId);
        } else {
            const next = format(addDays(new Date(currentDate), 1), "yyyy-MM-dd");
            loadCalendar(next, selectedView, selectedBarberId);
        }
    }, [currentDate, selectedView, selectedBarberId, loadCalendar]);

    const handleToday = useCallback(() => {
        const todayStr = format(new Date(), "yyyy-MM-dd");
        loadCalendar(todayStr, selectedView, selectedBarberId);
    }, [selectedView, selectedBarberId, loadCalendar]);

    const handleViewChange = useCallback((view: CalendarView) => {
        setSelectedView(view);
        loadCalendar(currentDate, view, selectedBarberId);
    }, [currentDate, selectedBarberId, loadCalendar]);

    const handleBarberFilter = useCallback((barberId: string) => {
        setSelectedBarberId(barberId);
        loadCalendar(currentDate, selectedView, barberId);
    }, [currentDate, selectedView, loadCalendar]);

    const openNewModal = useCallback((dateStr?: string, timeStr?: string, barberId?: string, outOfHours = false) => {
        setNewModalOutOfHours(outOfHours);
        setNewModalPrefill(null);
        setNewModalDate(dateStr || currentDate);
        setNewModalTime(timeStr || "09:00");
        setNewModalBarberId(barberId || data.barbers[0]?.id || "");
        setIsNewModalOpen(true);
    }, [currentDate, data.barbers]);

    useEffect(() => {
        if (initialAction) window.history.replaceState(null, "", `/admin/calendar?date=${initialData.selectedDate}`);
    }, [initialAction, initialData.selectedDate]);
    useEffect(() => {
        const onQuick = (e: Event) => {
            const action = parseCalendarQuickAction((e as CustomEvent).detail);
            if (action === "walkin") setIsWalkInOpen(true);
            else if (action === "block") setIsBlockModalOpen(true);
            else if (action === "new") openNewModal();
        };
        window.addEventListener(CALENDAR_QUICK_ACTION_EVENT, onQuick);
        return () => window.removeEventListener(CALENDAR_QUICK_ACTION_EVENT, onQuick);
    }, [openNewModal]);

    useEffect(() => {
        function handleKeyDown(e: KeyboardEvent) {
            if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
            const target = e.target as HTMLElement | null;
            const tag = target?.tagName?.toLowerCase();
            if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
                return;
            }
            if (document.querySelector('[aria-modal="true"], [role="dialog"]')) return;

            if (e.key === "ArrowLeft") {
                e.preventDefault();
                handlePrevPeriod();
            } else if (e.key === "ArrowRight") {
                e.preventDefault();
                handleNextPeriod();
            } else if (e.key === "t" || e.key === "T") {
                e.preventDefault();
                handleToday();
            } else if (e.key === "d" || e.key === "D") {
                e.preventDefault();
                handleViewChange("day");
            } else if (e.key === "w" || e.key === "W") {
                e.preventDefault();
                handleViewChange("week");
            } else if (e.key === "m" || e.key === "M") {
                e.preventDefault();
                handleViewChange("month");
            } else if (e.key === "n" || e.key === "N") {
                e.preventDefault();
                openNewModal();
            } else if (e.key === "k" || e.key === "K") {
                e.preventDefault();
                setIsWalkInOpen(true);
            } else if (e.key === "z" || e.key === "Z") {
                e.preventDefault();
                setIsCashDrawerOpen(true);
            } else if (e.key === "b" || e.key === "B") {
                e.preventDefault();
                setIsBlockModalOpen(true);
            } else if (e.key === "?") {
                e.preventDefault();
                setIsShortcutsOpen(true);
            }
        }

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [handlePrevPeriod, handleNextPeriod, handleToday, handleViewChange, openNewModal]);

    useEffect(() => {
        if (selectedView !== "day") return;
        let alive = true;
        getDayWaitlistAction(currentDate)
            .then((entries) => alive && setWaitlist(entries))
            .catch(() => alive && setWaitlist([]));
        return () => {
            alive = false;
        };
    }, [currentDate, selectedView]);

    const handleStatusChange = useCallback((appointmentId: string, newStatus: ReservationStatus, cancelReasonStr?: string) => {
        startTransition(async () => {
            const res = await updateAppointmentStatus(
                appointmentId,
                newStatus,
                cancelReasonStr ? { cancellationReason: cancelReasonStr } : undefined
            );
            if (res.error) {
                notify.error(res.error);
            } else {
                notify.success(
                    newStatus === "IN_PROGRESS"
                        ? "Klient na fotelu – wizyta rozpoczęta."
                        : newStatus === "NO_SHOW"
                            ? "Odnotowano No-Show. Nałożono ostrzeżenie na klienta!"
                            : "refund" in res && res.refund?.status === "REFUNDED"
                                ? `Wizyta odwołana. Zwrócono ${res.refund.amount.toFixed(2).replace(".", ",")} zł przez Stripe.`
                                : "refund" in res && res.refund?.status === "FAILED"
                                    ? "Wizyta odwołana, ale zwrot Stripe się nie powiódł – wykonaj go w Transakcjach."
                                    : "Status wizyty zaktualizowany!"
                );
                requestNavBadgesRefresh();
                loadCalendar(currentDate, selectedView, selectedBarberId);
                setSelectedAppointment(null);
                setIsCancelModalOpen(false);
            }
        });
    }, [currentDate, selectedView, selectedBarberId, loadCalendar]);

    const handleSaveNotes = useCallback(async (appointmentId: string, notes: string) => {
        const res = await updateAppointmentNotes(appointmentId, notes);
        if (res.error) {
            notify.error(res.error);
        } else {
            notify.success("Notatka wewnętrzna zapisana!");
            setSelectedAppointment((prev) => (prev ? { ...prev, internalNotes: notes } : null));
        }
    }, []);

    const handleInitiateReschedule = useCallback((
        apt: CalendarAppointmentItem,
        targetBId?: string,
        targetDateStr?: string,
        targetTimeStr?: string
    ) => {
        setAppointmentToReschedule(apt);
        setRescheduleTargetBarberId(targetBId || apt.barber.id);
        setRescheduleTargetDate(targetDateStr || format(new Date(apt.startTime), "yyyy-MM-dd"));
        setRescheduleTargetTime(targetTimeStr || format(new Date(apt.startTime), "HH:mm"));
        setIsRescheduleOpen(true);
    }, []);

    const handleQuickAction = useCallback((apt: CalendarAppointmentItem, action: AppointmentQuickAction) => {
        if (action === "checkout") {
            setCheckoutAppointmentId(apt.id);
        } else if (action === "start") {
            handleStatusChange(apt.id, "IN_PROGRESS");
        } else {
            handleStatusChange(apt.id, "NO_SHOW");
        }
    }, [handleStatusChange]);

    const handleConfirmRunningLate = useCallback(async () => {
        if (!lateBarberId) return;
        const res = await markBarberRunningLateAction(lateBarberId, 15);
        setLateBarberId(null);
        if ("error" in res && res.error) {
            notify.error(res.error);
            return;
        }
        if ("data" in res && res.data) {
            const { shifted, overflowAfterWorkEnd, barberName } = res.data;
            const emailed = shifted.filter((x) => x.notified === "EMAIL").length;
            notify.success(
                shifted.length === 0
                    ? `${barberName}: brak dalszych wizyt do przesunięcia.`
                    : `${barberName}: przesunięto ${shifted.length} wiz. o 15 min (e-mail: ${emailed}).`
            );
            if (overflowAfterWorkEnd.length > 0) {
                notify.error(`${overflowAfterWorkEnd.length} wiz. kończy się po godzinach pracy – przełóż je ręcznie.`);
            }
        }
        loadCalendar(currentDate, selectedView, selectedBarberId);
    }, [lateBarberId, currentDate, selectedView, selectedBarberId, loadCalendar]);

    const handleSearch = useCallback(async (query: string) => {
        const res = await searchCalendarAppointmentsAction(query);
        if (res.error || !res.data) {
            notify.error(res.error ?? "Nie udało się wyszukać wizyt.");
            return null;
        }
        return res.data;
    }, []);

    const handlePickSearchHit = useCallback(async (hit: CalendarSearchHit) => {
        const result = await getCalendarSalonData(hit.date, "day");
        setData(result);
        setCurrentDate(hit.date);
        setSelectedView("day");
        setSelectedBarberId("all");
        setSelectedAppointment(result.appointments.find((a) => a.id === hit.reservationId) ?? null);
    }, []);

    const handleDropAppointment = useCallback((
        appointmentId: string,
        targetBarberId: string,
        timeStr: string
    ) => {
        const apt = data.appointments.find((a) => a.id === appointmentId);
        if (apt) {
            handleInitiateReschedule(apt, targetBarberId || apt.barber.id, currentDate, timeStr);
        }
    }, [data.appointments, currentDate, handleInitiateReschedule]);

    return (
        <div className="flex flex-col gap-6 w-full">
            <PageHeader
                title="Kalendarz Wizyt Salonu"
                actions={
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => void live.refresh()}
                            aria-label={`${live.isStale ? "Brak połączenia – dane mogą być nieaktualne" : isInteracting ? "Odświeżanie wstrzymane podczas edycji" : "Na żywo"}. Odśwież teraz`}
                            className="min-h-11 px-3 rounded-xl border border-surface-container-high bg-surface-container text-xs font-bold text-on-surface-variant inline-flex items-center gap-2 cursor-pointer hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <span
                                aria-hidden
                                className={`w-2 h-2 rounded-full ${live.isStale ? "bg-warning" : isInteracting ? "bg-on-surface-variant" : live.isSyncing ? "bg-success/60" : "bg-success"}`}
                            />
                            <span className="hidden sm:inline">{live.isStale ? "Brak połączenia" : isInteracting ? "Wstrzymano" : "Na żywo"}</span>
                        </button>
                    </div>
                }
            />

            <CalendarToolbar
                currentDate={currentDate}
                selectedView={selectedView}
                selectedBarberId={selectedBarberId}
                colorMode={colorMode}
                barbers={data.barbers}
                onViewChange={handleViewChange}
                onColorModeChange={setColorMode}
                onBarberChange={handleBarberFilter}
                onDateChange={(d) => loadCalendar(d, selectedView, selectedBarberId)}
                onPrev={handlePrevPeriod}
                onNext={handleNextPeriod}
                onToday={handleToday}
                onOpenShortcuts={() => setIsShortcutsOpen(true)}
                onOpenNewModal={() => openNewModal(currentDate)}
                onOpenBlockModal={() => setIsBlockModalOpen(true)}
                onOpenWalkIn={() => setIsWalkInOpen(true)}
                onOpenCashDrawer={() => setIsCashDrawerOpen(true)}
                onSearch={handleSearch}
                onPickSearchHit={(hit) => void handlePickSearchHit(hit)}
                onOpenWaitlist={() => setIsWaitlistOpen(true)}
                waitlistCount={selectedView === "day" ? waitlist.length : 0}
            />

            <CalendarLegend colorMode={colorMode} barbers={data.barbers} />

            {isPending && (
                <div className="w-full h-1 bg-surface-container-high rounded-full overflow-hidden">
                    <div className="w-1/2 h-full bg-primary animate-pulse" />
                </div>
            )}

            <div className="bg-surface-container border border-surface-container-high rounded-2xl shadow-xl overflow-hidden">
                {selectedView === "day" ? (
                    <>
                        <MobileAgenda
                            data={data}
                            colorMode={colorMode}
                            onSelectAppointment={setSelectedAppointment}
                            onCellClick={(timeStr, bId) => openNewModal(currentDate, timeStr, bId)}
                            onOpenCheckout={setCheckoutAppointmentId}
                            onOpenReschedule={(apt) => handleInitiateReschedule(apt)}
                            onQuickAction={handleQuickAction}
                        />

                        <div className="hidden md:block">
                            <DayGrid
                                data={data}
                                selectedBarberId={selectedBarberId}
                                colorMode={colorMode}
                                onSelectAppointment={setSelectedAppointment}
                                onCellClick={(timeStr, bId, outOfHours) => openNewModal(currentDate, timeStr, bId, outOfHours)}
                                onDropAppointment={handleDropAppointment}
                                onRunningLate={setLateBarberId}
                            />
                        </div>
                    </>
                ) : selectedView === "week" ? (
                    <WeekGrid
                        data={data}
                        colorMode={colorMode}
                        onSelectAppointment={setSelectedAppointment}
                        onCellClick={(timeStr, dStr, outOfHours) => openNewModal(dStr, timeStr, undefined, outOfHours)}
                        onShowDay={(dStr) => loadCalendar(dStr, "day", selectedBarberId)}
                    />
                ) : (
                    <MonthGrid data={data} onSelectDay={(dStr) => loadCalendar(dStr, "day", selectedBarberId)} />
                )}
            </div>

            <QuickAddMenu
                onOpenNewAppointment={() => openNewModal(currentDate)}
                onOpenBlockSlot={() => setIsBlockModalOpen(true)}
            />

            <AppointmentSheet
                appointment={selectedAppointment}
                onVipChanged={() => void live.refresh()}
                onClose={() => setSelectedAppointment(null)}
                onStatusChange={handleStatusChange}
                onOpenCancel={(apt) => {
                    setAppointmentToCancel(apt);
                    setIsCancelModalOpen(true);
                }}
                onOpenReschedule={(apt) => handleInitiateReschedule(apt)}
                onOpenCheckout={(id) => setCheckoutAppointmentId(id)}
                onOpenChangeServices={(id) => {
                    setSelectedAppointment(null);
                    setChangeServicesId(id);
                }}
                onSaveNotes={handleSaveNotes}
                isPending={isPending}
            />

            <ChangeServicesModal
                reservationId={changeServicesId}
                onClose={() => setChangeServicesId(null)}
                onChanged={() => loadCalendar(currentDate, selectedView, selectedBarberId)}
            />

            <NewAppointmentModal
                isOpen={isNewModalOpen}
                onClose={() => {
                    setIsNewModalOpen(false);
                    setNewModalPrefill(null);
                }}
                onSuccess={() => loadCalendar(currentDate, selectedView, selectedBarberId)}
                prefill={newModalPrefill}
                initialDate={newModalDate}
                initialTime={newModalTime}
                initialBarberId={newModalBarberId}
                barbers={data.barbers}
                outOfHours={newModalOutOfHours}
            />

            <TimeSlotBlockModal
                isOpen={isBlockModalOpen}
                onClose={() => setIsBlockModalOpen(false)}
                onSuccess={() => loadCalendar(currentDate, selectedView, selectedBarberId)}
                currentDate={currentDate}
                barbers={data.barbers}
            />

            <ShortcutsModal
                isOpen={isShortcutsOpen}
                onClose={() => setIsShortcutsOpen(false)}
            />

            <CancelModal
                isOpen={isCancelModalOpen}
                appointment={appointmentToCancel}
                onClose={() => {
                    setIsCancelModalOpen(false);
                    setAppointmentToCancel(null);
                }}
                onConfirm={(aptId, reason) => handleStatusChange(aptId, "CANCELLED", reason)}
                isPending={isPending}
            />

            {isRescheduleOpen && appointmentToReschedule && (
                <RescheduleModal
                    isOpen={isRescheduleOpen}
                    appointment={appointmentToReschedule}
                    barbers={data.barbers}
                    initialBarberId={rescheduleTargetBarberId}
                    initialDateStr={rescheduleTargetDate}
                    initialTimeStr={rescheduleTargetTime}
                    onClose={() => {
                        setIsRescheduleOpen(false);
                        setAppointmentToReschedule(null);
                    }}
                    onSuccess={() => {
                        loadCalendar(currentDate, selectedView, selectedBarberId);
                        setSelectedAppointment(null);
                    }}
                />
            )}

            {isWalkInOpen && (
                <WalkInModal
                    isOpen
                    onClose={() => setIsWalkInOpen(false)}
                    onSuccess={() => {
                        requestNavBadgesRefresh();
                        const todayStr = format(new Date(), "yyyy-MM-dd");
                        loadCalendar(todayStr, "day", selectedBarberId);
                    }}
                />
            )}

            {isCashDrawerOpen && (
                <CashDrawerModal
                    isOpen
                    onClose={() => {
                        setIsCashDrawerOpen(false);
                        requestNavBadgesRefresh();
                    }}
                />
            )}

            <WaitlistSheet
                isOpen={isWaitlistOpen}
                onClose={() => setIsWaitlistOpen(false)}
                dateLabel={currentDate}
                entries={waitlist}
                onBook={(entry) => {
                    setIsWaitlistOpen(false);
                    openNewModal(currentDate, undefined, entry.barberId !== "any" ? entry.barberId : undefined);
                }}
            />

            <ConfirmDestructive
                isOpen={Boolean(lateBarberId)}
                onClose={() => setLateBarberId(null)}
                onConfirm={handleConfirmRunningLate}
                title="Spóźnienie +15 min"
                description={`Wizyta w toku zostanie wydłużona, a dzisiejsze nierozpoczęte wizyty ${data.barbers.find((b) => b.id === lateBarberId)?.name ?? "barbera"
                    } przesuną się o 15 min. Klienci dostaną powiadomienie w aplikacji i e-mail.`}
                confirmButtonText="Przesuń i powiadom"
                isDestructive={false}
            />

            {checkoutAppointmentId && (
                <CheckoutModal
                    isOpen={Boolean(checkoutAppointmentId)}
                    reservationId={checkoutAppointmentId}
                    onClose={() => setCheckoutAppointmentId(null)}
                    onSuccess={() => {
                        requestNavBadgesRefresh();
                        loadCalendar(currentDate, selectedView, selectedBarberId);
                        setSelectedAppointment(null);
                        setCheckoutAppointmentId(null);
                    }}
                    onReservationUpdated={() => {
                        requestNavBadgesRefresh();
                        loadCalendar(currentDate, selectedView, selectedBarberId);
                        setSelectedAppointment(null);
                    }}
                />
            )}
        </div>
    );
}
