"use client";

import type { WalkInPrefill } from "@/lib/calendar/walkin-prefill";
import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import React, { useState, useEffect, useRef } from "react";
import { Modal } from "@/app/admin/_kit/ui";
import { Avatar } from "@/lib/ui/Avatar";
import { formatPLN } from "@/lib/format";
import { Search, Check, Crown, Loader2, TicketPercent, X } from "lucide-react";
import type { ServiceCategory } from "@prisma/client";
import { ServiceThumbnail } from "@/lib/ui/ServiceThumbnail";
import { groupByCategory } from "@/lib/services/category";
import { SLOT_STATE_LABEL } from "@/lib/booking/slot-states";
import { getManualBookingSlotsAction, getClientVipBalanceAction, previewManualQuoteAction, type ManualBookingSlots, type ClientVipBalance, type ManualQuotePreview } from "../manual-booking-actions";
import { applyVipBenefitAction } from "../vip-actions";
import { notify } from "@/lib/ui/notify";
import type {
    ServiceOption,
    CustomerSearchResult,
} from "./types";
import { TIME_OPTIONS } from "./types";
import {
    searchCustomers,
    getCalendarServices,
    createManualAppointment,
} from "../actions";

interface NewAppointmentModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess: () => void;
    initialDate: string;
    initialTime?: string;
    initialBarberId?: string;
    barbers: { id: string; name: string }[];
    outOfHours?: boolean;
    prefill?: WalkInPrefill | null;
}

/** Okno nowej wizyty w kalendarzu (rezerwacja telefoniczna lub walk-in). */
export function NewAppointmentModal(props: NewAppointmentModalProps) {
    if (!props.isOpen) return null;

    return (
        <Modal guardUnsavedChanges
            isOpen={props.isOpen}
            onClose={props.onClose}
            title="Nowa Wizyta w Salonie"
            size="xl"
        >
            <NewAppointmentForm
                key={`${props.initialDate}-${props.initialTime}-${props.initialBarberId}-${props.outOfHours ? "ooh" : ""}-${props.prefill ? "walkin" : ""}`}
                {...props}
            />
        </Modal>
    );
}

function NewAppointmentForm({
    onClose,
    onSuccess,
    initialDate,
    initialTime,
    initialBarberId = "",
    barbers,
    outOfHours = false,
    prefill = null,
}: NewAppointmentModalProps) {
    const [needsOutOfHoursConfirm, setNeedsOutOfHoursConfirm] = useState(outOfHours);
    const [allowOutOfHours, setAllowOutOfHours] = useState(false);
    const [date, setDate] = useState(initialDate);
    const [time, setTime] = useState(initialTime ?? "09:00");
    const autoPickTime = useRef(!initialTime);
    const [barberId, setBarberId] = useState(initialBarberId || barbers[0]?.id || "");

    const [customerType, setCustomerType] = useState<"existing" | "new" | "guest">(prefill ? "guest" : "existing");
    const [customerSearchQuery, setCustomerSearchQuery] = useState("");
    const [customerSearchResults, setCustomerSearchResults] = useState<CustomerSearchResult[]>([]);
    const [selectedCustomer, setSelectedCustomer] = useState<CustomerSearchResult | null>(null);
    const [isSearchingCustomers, setIsSearchingCustomers] = useState(false);

    const [newCustomerFirstName, setNewCustomerFirstName] = useState("");
    const [newCustomerLastName, setNewCustomerLastName] = useState("");
    const [newCustomerPhone, setNewCustomerPhone] = useState("");
    const [newCustomerEmail, setNewCustomerEmail] = useState("");
    const [newGuestName, setNewGuestName] = useState(prefill?.guestName || "Klient z ulicy");
    const [newGuestPhone, setNewGuestPhone] = useState(prefill?.guestPhone ?? "");

    const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>(prefill?.serviceIds ?? []);
    const [allServices, setAllServices] = useState<ServiceOption[]>([]);
    const [paymentMethod, setPaymentMethod] = useState<"ON_SITE" | "ONLINE">("ON_SITE");
    const [isPaid, setIsPaid] = useState(false);
    const [internalNotes, setInternalNotes] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        getCalendarServices().then((svcs) => setAllServices(svcs as ServiceOption[]));
    }, []);

    const [serviceQuery, setServiceQuery] = useState("");
    const [manualTime, setManualTime] = useState(false);
    const [slots, setSlots] = useState<{ key: string; data: ManualBookingSlots | { error: string } } | null>(null);
    const slotsKey = `${barberId}|${date}|${[...selectedServiceIds].sort().join(",")}`;
    useEffect(() => {
        let alive = true;
        getManualBookingSlotsAction({ barberId, date, serviceIds: selectedServiceIds })
            .then((data) => {
                if (!alive) return;
                setSlots({ key: slotsKey, data });
                if (autoPickTime.current && !("error" in data)) {
                    const first = data.tiles.find((t) => t.state === "free");
                    if (first) setTime(first.time);
                }
            })
            .catch(() => alive && setSlots({ key: slotsKey, data: { error: "Nie udało się pobrać grafiku." } }));
        return () => {
            alive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [slotsKey]);
    const slotsLoading = slots?.key !== slotsKey;
    const slotData = slots && !slotsLoading && !("error" in slots.data) ? slots.data : null;
    const selectedTile = slotData?.tiles.find((t) => t.time === time) ?? null;

    const [vip, setVip] = useState<{ userId: string; data: ClientVipBalance | null } | null>(null);
    const [useVip, setUseVip] = useState(false);
    const vipUserId = customerType === "existing" ? selectedCustomer?.id ?? null : null;
    useEffect(() => {
        if (!vipUserId) return;
        let alive = true;
        getClientVipBalanceAction(vipUserId).then((data) => alive && setVip({ userId: vipUserId, data }));
        return () => {
            alive = false;
        };
    }, [vipUserId]);
    const vipBalance = vip && vip.userId === vipUserId ? vip.data : null;

    useEffect(() => {
        if (!customerSearchQuery || customerSearchQuery.trim().length === 0) {
            const timer = setTimeout(() => {
                setCustomerSearchResults([]);
                setIsSearchingCustomers(false);
            }, 0);
            return () => clearTimeout(timer);
        }
        const timer = setTimeout(async () => {
            setIsSearchingCustomers(true);
            const results = await searchCustomers(customerSearchQuery);
            setCustomerSearchResults(results as CustomerSearchResult[]);
            setIsSearchingCustomers(false);
        }, 200);
        return () => clearTimeout(timer);
    }, [customerSearchQuery]);

    const [codeInput, setCodeInput] = useState("");
    const [submittedCode, setSubmittedCode] = useState("");
    const [preview, setPreview] = useState<{ key: string; data: ManualQuotePreview | { error: string } } | null>(null);
    const codeUserId = customerType === "existing" ? selectedCustomer?.id ?? null : null;
    const previewKey = `${barberId}|${date}|${time}|${[...selectedServiceIds].sort().join(",")}|${submittedCode}|${codeUserId ?? ""}`;
    useEffect(() => {
        if (selectedServiceIds.length === 0 || !barberId) return;
        let alive = true;
        const t = window.setTimeout(() => {
            previewManualQuoteAction({ barberId, date, time, serviceIds: selectedServiceIds, discountCode: submittedCode || undefined, userId: codeUserId })
                .then((data) => alive && setPreview({ key: previewKey, data }))
                .catch(() => alive && setPreview({ key: previewKey, data: { error: "Nie udało się wyliczyć ceny." } }));
        }, 250);
        return () => {
            alive = false;
            window.clearTimeout(t);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [previewKey]);
    const quote = preview && preview.key === previewKey && !("error" in preview.data) ? preview.data : null;
    const isQuoting = selectedServiceIds.length > 0 && preview?.key !== previewKey;
    const codeApplied = Boolean(quote?.appliedCode && quote.codeDiscount > 0);

    const selectedServiceObjs = allServices.filter((s) => selectedServiceIds.includes(s.id));
    const totalPrice = quote ? quote.totalPrice : selectedServiceObjs.reduce((acc, s) => acc + s.price, 0);
    const totalDuration = selectedServiceObjs.reduce((acc, s) => acc + s.duration, 0);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (selectedServiceIds.length === 0) {
            notify.error("Wybierz co najmniej jedną usługę!");
            return;
        }

        if (customerType === "existing" && !selectedCustomer) {
            notify.error("Wyszukaj i wybierz klienta z bazy lub przełącz na 'Nowy klient' / 'Walk-in'!");
            return;
        }

        if (customerType === "new" && !newCustomerFirstName.trim()) {
            notify.error("Podaj imię nowego klienta!");
            return;
        }

        if (customerType === "guest" && !newGuestName.trim()) {
            notify.error("Podaj nazwę lub imię gościa!");
            return;
        }

        setIsSubmitting(true);

        const res = await createManualAppointment({
            barberId,
            date,
            time,
            serviceIds: selectedServiceIds,
            customerType,
            existingUserId: customerType === "existing" ? selectedCustomer?.id : undefined,
            newCustomer:
                customerType === "new"
                    ? {
                        firstName: newCustomerFirstName.trim(),
                        lastName: newCustomerLastName.trim() || undefined,
                        phone: newCustomerPhone.trim() || undefined,
                        email: newCustomerEmail.trim() || undefined,
                    }
                    : undefined,
            guestCustomer:
                customerType === "guest"
                    ? {
                        name: newGuestName.trim() || "Klient z ulicy",
                        phone: newGuestPhone.trim() || undefined,
                    }
                    : undefined,
            paymentMethod,
            isPaid,
            internalNotes: internalNotes.trim() || undefined,
            source: customerType === "guest" ? "WALK_IN" : "PHONE",
            allowOutOfHours: needsOutOfHoursConfirm && allowOutOfHours,
            discountCode: codeApplied && !useVip ? (quote?.appliedCode ?? undefined) : undefined,
        });

        setIsSubmitting(false);

        if (res.error) {
            if ("code" in res && res.code === "OUT_OF_HOURS") setNeedsOutOfHoursConfirm(true);
            if ("code" in res && res.code === "DISCOUNT_CODE") setSubmittedCode("");
            notify.error(res.error);
        } else {
            if (useVip && !isPaid && vipBalance?.canUse && "reservationId" in res && res.reservationId) {
                const vipRes = await applyVipBenefitAction(res.reservationId);
                if (vipRes.error) notify.error(`Wizyta zapisana, ale pakiet VIP nie został zastosowany: ${vipRes.error}`);
            }
            notify.success("Wizyta została pomyślnie dodana do kalendarza salonu!");
            onSuccess();
            onClose();
        }
    };

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div>
                <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant block mb-1.5">
                    Dane Klienta *
                </label>
                <div className="grid grid-cols-3 gap-2 mb-2.5">
                    <button
                        type="button"
                        onClick={() => setCustomerType("existing")}
                        className={`p-2.5 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${customerType === "existing"
                                ? "bg-primary text-on-primary border-primary shadow-xs"
                                : "bg-surface-container-high/40 border-surface-container-high text-on-surface"
                            }`}
                    >
                        Klient z Bazy
                    </button>
                    <button
                        type="button"
                        onClick={() => setCustomerType("new")}
                        className={`p-2.5 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${customerType === "new"
                                ? "bg-primary text-on-primary border-primary shadow-xs"
                                : "bg-surface-container-high/40 border-surface-container-high text-on-surface"
                            }`}
                    >
                        Nowy Klient
                    </button>
                    <button
                        type="button"
                        onClick={() => setCustomerType("guest")}
                        className={`p-2.5 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${customerType === "guest"
                                ? "bg-primary text-on-primary border-primary shadow-xs"
                                : "bg-surface-container-high/40 border-surface-container-high text-on-surface"
                            }`}
                    >
                        Walk-in / Gość
                    </button>
                </div>

                {customerType === "existing" ? (
                    <div className="bg-surface-container-high/40 p-3.5 rounded-2xl border border-surface-container-high space-y-2">
                        <div className="relative">
                            <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-3 pointer-events-none" />
                            <input
                                type="text"
                                placeholder="Wpisz imię, nazwisko, telefon lub email klienta..."
                                value={customerSearchQuery}
                                onChange={(e) => setCustomerSearchQuery(e.target.value)}
                                className="w-full pl-9 bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl p-2.5 outline-none focus:border-primary"
                            />
                            {isSearchingCustomers && (
                                <span className="absolute right-3 top-3 text-xs text-primary animate-pulse font-bold">
                                    Szukam...
                                </span>
                            )}
                        </div>

                        {customerSearchResults.length > 0 && (
                            <div className="border border-surface-container-high rounded-xl max-h-44 overflow-y-auto divide-y divide-surface-container-high/40 bg-surface-container-lowest shadow-lg">
                                {customerSearchResults.map((c) => (
                                    <div
                                        key={c.id}
                                        onClick={() => {
                                            setSelectedCustomer(c);
                                            setCustomerSearchQuery("");
                                            setCustomerSearchResults([]);
                                        }}
                                        className="p-2.5 text-xs hover:bg-primary/10 cursor-pointer flex items-center justify-between transition-colors"
                                    >
                                        <div className="flex items-center gap-2.5">
                                            <Avatar seed={c.id} src={c.avatarUrl} name={c.fullName} size="sm" />
                                            <div>
                                                <div className="font-bold text-on-surface">{c.fullName}</div>
                                                <div className="text-xs text-on-surface-variant tabular-nums">
                                                    {c.phonePrefix} {c.phoneBody} • {c.email}
                                                </div>
                                            </div>
                                        </div>
                                        {c.noShowCount > 0 && (
                                            <span className="text-xs font-bold text-danger-fg bg-danger-bg border border-danger-border px-1.5 py-0.5 rounded">
                                                {c.noShowCount} No-Show
                                            </span>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}

                        {selectedCustomer && (
                            <div className="p-3 rounded-xl bg-primary/15 border border-primary/40 flex items-center justify-between text-xs">
                                <div className="flex items-center gap-2.5">
                                    <Avatar seed={selectedCustomer.id} src={selectedCustomer.avatarUrl} name={selectedCustomer.fullName} size="md" />
                                    <div>
                                        <span className="font-bold text-primary block text-xs">{selectedCustomer.fullName}</span>
                                        <span className="text-xs text-on-surface-variant tabular-nums">
                                            {selectedCustomer.phonePrefix} {selectedCustomer.phoneBody} • {selectedCustomer.email}
                                        </span>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setSelectedCustomer(null)}
                                    className="text-xs text-danger-fg font-bold hover:underline cursor-pointer"
                                >
                                    Zmień
                                </button>
                            </div>
                        )}
                        {selectedCustomer && vipBalance && (
                            <label className="min-h-11 p-3 rounded-xl border border-primary/40 bg-primary/10 flex items-start gap-2.5 text-xs cursor-pointer" data-testid="new-appointment-vip">
                                <Checkbox bare checked={useVip} disabled={!vipBalance.canUse || isPaid || codeApplied} onChange={(e) => setUseVip(e.target.checked)} className="mt-0.5" />
                                <span>
                                    <span className="font-bold text-on-surface inline-flex items-center gap-1.5">
                                        <Crown className="w-4 h-4 text-primary" aria-hidden /> Rozlicz z pakietu {vipBalance.planName ?? "VIP"}
                                    </span>
                                    <span className="block text-on-surface-variant tabular-nums">
                                        Wizyty {vipBalance.fullUsed}/{vipBalance.fullTotal} · Odświeżenia {vipBalance.refreshUsed}/{vipBalance.refreshTotal} w tym okresie
                                        {!vipBalance.canUse && " – limit wykorzystany (rozliczenie ponad limit: szczegóły wizyty, uprawnienie kierownika)"}
                                    </span>
                                </span>
                            </label>
                        )}
                    </div>
                ) : customerType === "guest" ? (
                    <div className="bg-surface-container-high/40 p-3.5 rounded-2xl border border-surface-container-high space-y-2.5">
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="text-xs font-bold text-on-surface-variant block mb-1">
                                    Nazwa / Imię Gościa *
                                </label>
                                <input
                                    type="text"
                                    placeholder="np. Klient z ulicy"
                                    value={newGuestName}
                                    onChange={(e) => setNewGuestName(e.target.value)}
                                    required
                                    className="w-full bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl p-2.5 outline-none focus:border-primary"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-on-surface-variant block mb-1">
                                    Telefon (opcjonalny)
                                </label>
                                <input
                                    type="tel"
                                    placeholder="np. 500 100 200"
                                    value={newGuestPhone}
                                    onChange={(e) => setNewGuestPhone(e.target.value)}
                                    className="w-full bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl p-2.5 outline-none focus:border-primary tabular-nums"
                                />
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="bg-surface-container-high/40 p-3.5 rounded-2xl border border-surface-container-high space-y-2.5">
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="text-xs font-bold text-on-surface-variant block mb-1">Imię *</label>
                                <input
                                    type="text"
                                    placeholder="np. Piotr"
                                    value={newCustomerFirstName}
                                    onChange={(e) => setNewCustomerFirstName(e.target.value)}
                                    required
                                    className="w-full bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl p-2.5 outline-none focus:border-primary"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-on-surface-variant block mb-1">Nazwisko</label>
                                <input
                                    type="text"
                                    placeholder="np. Nowak"
                                    value={newCustomerLastName}
                                    onChange={(e) => setNewCustomerLastName(e.target.value)}
                                    className="w-full bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl p-2.5 outline-none focus:border-primary"
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="text-xs font-bold text-on-surface-variant block mb-1">Telefon</label>
                                <input
                                    type="tel"
                                    placeholder="np. 500 100 200"
                                    value={newCustomerPhone}
                                    onChange={(e) => setNewCustomerPhone(e.target.value)}
                                    className="w-full bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl p-2.5 outline-none focus:border-primary tabular-nums"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-on-surface-variant block mb-1">E-mail</label>
                                <input
                                    type="email"
                                    placeholder="np. piotr@example.com"
                                    value={newCustomerEmail}
                                    onChange={(e) => setNewCustomerEmail(e.target.value)}
                                    className="w-full bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl p-2.5 outline-none focus:border-primary"
                                />
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <fieldset>
                <legend className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-1.5">Usługi (zaznacz co najmniej jedną) *</legend>
                <div className="relative mb-2">
                    <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden />
                    <input
                        type="search"
                        value={serviceQuery}
                        onChange={(e) => setServiceQuery(e.target.value)}
                        placeholder="Szukaj usługi"
                        aria-label="Szukaj usługi"
                        className="w-full min-h-11 pl-9 bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl px-3 outline-none focus:border-primary"
                    />
                </div>
                <div className="border border-surface-container-high rounded-2xl p-2 bg-surface-container-high/40 max-h-80 overflow-y-auto space-y-3" data-testid="new-appointment-services">
                    {allServices.length === 0 ? (
                        <div className="text-center py-4 text-xs text-on-surface-variant">Ładowanie cennika usług...</div>
                    ) : (
                        groupByCategory(allServices.map((svc) => ({ ...svc, category: svc.category as ServiceCategory })), serviceQuery).map((g) => (
                            <div key={g.category}>
                                <p className="px-1 pb-1 text-xs font-bold text-on-surface-variant">{g.label}</p>
                                <ul className="grid grid-cols-1 @lg:grid-cols-2 gap-1.5">
                                    {g.items.map((svc) => {
                                        const isSelected = selectedServiceIds.includes(svc.id);
                                        const notByBarber = svc.barbers.length > 0 && !svc.barbers.some((b) => b.id === barberId);
                                        return (
                                            <li key={svc.id}>
                                                <button
                                                    type="button"
                                                    role="checkbox"
                                                    aria-checked={isSelected}
                                                    onClick={() =>
                                                        setSelectedServiceIds((prev) => (isSelected ? prev.filter((id) => id !== svc.id) : [...prev, svc.id]))
                                                    }
                                                    className={`w-full min-h-11 p-2 rounded-xl text-xs flex items-center gap-2.5 text-left cursor-pointer transition-colors border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${isSelected ? "bg-primary/20 border-primary/40" : "border-transparent hover:bg-surface-container-high"
                                                        }`}
                                                >
                                                    <span className={`w-4 h-4 shrink-0 rounded border flex items-center justify-center ${isSelected ? "bg-primary border-primary text-on-primary" : "border-surface-container-high"}`}>
                                                        {isSelected && <Check className="w-3 h-3 stroke-3" aria-hidden />}
                                                    </span>
                                                    <ServiceThumbnail services={[{ name: svc.name, imageUrl: svc.imageUrl ?? null }]} size="sm" />
                                                    <span className="min-w-0 flex-1">
                                                        <span className={`block truncate text-on-surface ${isSelected ? "font-bold" : "font-semibold"}`}>{svc.name}</span>
                                                        <span className="block text-on-surface-variant tabular-nums">
                                                            {svc.duration} min{svc.isAddon ? " · dodatek" : ""}
                                                            {notByBarber ? " · nie u tego barbera" : ""}
                                                        </span>
                                                    </span>
                                                    <span className="text-on-surface font-bold tabular-nums shrink-0">{formatPLN(svc.price, { minimumFractionDigits: 0 })}</span>
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        ))
                    )}
                </div>
            </fieldset>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    Barber *
                    <select
                        value={barberId}
                        onChange={(e) => setBarberId(e.target.value)}
                        className="mt-1 w-full min-h-11 bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl px-2.5 outline-none focus:border-primary font-medium normal-case tracking-normal"
                    >
                        {barbers.map((b) => (
                            <option key={b.id} value={b.id}>
                                {b.name}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    Data *
                    <input
                        type="date"
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                        className="mt-1 w-full min-h-11 bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl px-2.5 outline-none focus:border-primary font-medium"
                    />
                </label>
            </div>

            <fieldset>
                <legend className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-1.5">
                    Godzina * {slotData && <span className="normal-case tracking-normal font-semibold">(blokada {slotData.blockMinutes} min)</span>}
                </legend>
                {slotsLoading ? (
                    <p className="text-xs text-on-surface-variant inline-flex items-center gap-2 py-2">
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Sprawdzam grafik…
                    </p>
                ) : slots && "error" in slots.data ? (
                    <p className="text-xs text-danger-fg py-2">{slots.data.error}</p>
                ) : slotData && !slotData.isWorking ? (
                    <p className="text-xs text-warning-fg py-2">{slotData.reason || "Barber nie pracuje w tym dniu."}</p>
                ) : slotData ? (
                    <div className="grid grid-cols-4 @md:grid-cols-6 @2xl:grid-cols-8 gap-1.5" role="radiogroup" aria-label="Dostępne godziny" data-testid="manual-slot-grid">
                        {slotData.tiles.map((t) => {
                            const on = !manualTime && time === t.time;
                            const disabled = t.state !== "free";
                            return (
                                <button
                                    key={t.time}
                                    type="button"
                                    role="radio"
                                    aria-checked={on}
                                    disabled={disabled}
                                    title={`${t.time} – ${SLOT_STATE_LABEL[t.state]}`}
                                    aria-label={`${t.time}, ${SLOT_STATE_LABEL[t.state]}`}
                                    data-state={t.state}
                                    onClick={() => {
                                        autoPickTime.current = false;
                                        setTime(t.time);
                                        setManualTime(false);
                                    }}
                                    className={`min-h-11 rounded-xl text-xs font-bold tabular-nums border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${on
                                            ? "bg-primary text-on-primary border-primary"
                                            : t.state === "free"
                                                ? "bg-surface-container-lowest border-surface-container-high text-on-surface hover:border-primary cursor-pointer"
                                                : t.state === "short"
                                                    ? "bg-surface-container-lowest border-warning-border/60 text-on-surface-variant cursor-not-allowed"
                                                    : "bg-surface-container-high/30 border-transparent text-on-surface-variant/60 line-through cursor-not-allowed"
                                        }`}
                                >
                                    {t.time}
                                </button>
                            );
                        })}
                    </div>
                ) : null}
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-on-surface-variant">
                    <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded border border-surface-container-high bg-surface-container-lowest" aria-hidden /> wolna</span>
                    <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded border border-warning-border/60" aria-hidden /> za krótko</span>
                    <span className="inline-flex items-center gap-1 line-through"><span className="w-3 h-3 rounded bg-surface-container-high/30" aria-hidden /> zajęta</span>
                    <label className="ml-auto inline-flex items-center gap-1.5">
                        Inna godzina:
                        <select
                            value={manualTime ? time : ""}
                            onChange={(e) => {
                                if (!e.target.value) return setManualTime(false);
                                autoPickTime.current = false;
                                setTime(e.target.value);
                                setManualTime(true);
                            }}
                            aria-label="Inna godzina (poza siatką grafiku)"
                            className="min-h-11 bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl px-2 outline-none focus:border-primary tabular-nums"
                        >
                            <option value="">–</option>
                            {TIME_OPTIONS.map((t) => (
                                <option key={t} value={t}>
                                    {t}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
                {!slotsLoading && slotData?.isWorking && (manualTime || !selectedTile || selectedTile.state !== "free") && (
                    <p className="mt-1.5 text-xs text-warning-fg" role="status">
                        {time} jest poza wolnymi godzinami grafiku – system sprawdzi kolizje przy zapisie.
                    </p>
                )}
            </fieldset>

            {needsOutOfHoursConfirm && (
                <div className="rounded-xl border border-warning-border bg-warning-bg p-3 space-y-2" role="group" aria-label="Wizyta poza godzinami">
                    <p className="text-xs font-bold text-warning-fg">Termin poza godzinami pracy salonu lub barbera</p>
                    <p className="text-xs text-on-surface-variant">Urlopy, blokady i kolizje nadal obowiązują; zapis trafia do dziennika zdarzeń.</p>
                    <Checkbox
                        checked={allowOutOfHours}
                        onChange={(e) => setAllowOutOfHours(e.target.checked)}
                        label="Potwierdzam wizytę poza godzinami"
                        className="text-xs text-on-surface font-semibold"
                    />
                </div>
            )}

            <div className="bg-surface-container-high/40 p-3.5 rounded-2xl border border-surface-container-high space-y-2" data-testid="manual-discount-code">
                {codeApplied && quote ? (
                    <div className="flex flex-wrap items-center justify-between gap-2" role="status">
                        <span className="flex items-start gap-2 text-xs text-on-surface min-w-0">
                            <TicketPercent className="w-4 h-4 text-success-fg shrink-0 mt-0.5" aria-hidden />
                            <span className="min-w-0">
                                Kod <strong className="tracking-wider">{quote.appliedCode}</strong> ({quote.appliedCodeLabel}):{" "}
                                <strong className="text-success-fg tabular-nums">−{formatPLN(quote.codeSavings)}</strong>
                                {quote.replacedPromotionNames.length > 0 && (
                                    <span className="block text-on-surface-variant">Zastąpił promocję „{quote.replacedPromotionNames.join("”, „")}” (korzystniej dla klienta).</span>
                                )}
                            </span>
                        </span>
                        <button
                            type="button"
                            onClick={() => {
                                setSubmittedCode("");
                                setCodeInput("");
                            }}
                            className="min-h-11 px-3 rounded-xl text-xs font-bold text-on-surface-variant hover:text-on-surface inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <X className="w-4 h-4" aria-hidden /> Usuń kod
                        </button>
                    </div>
                ) : (
                    <>
                        <label htmlFor="manual-discount-code" className="text-xs font-bold text-on-surface-variant block">
                            Kod rabatowy
                        </label>
                        <div className="flex gap-2">
                            <input
                                id="manual-discount-code"
                                value={codeInput}
                                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        if (codeInput.trim()) setSubmittedCode(codeInput.trim().replace(/\s+/g, ""));
                                    }
                                }}
                                disabled={useVip}
                                maxLength={40}
                                autoComplete="off"
                                spellCheck={false}
                                placeholder="np. FC-7KQ2-M9XP"
                                aria-describedby="manual-discount-code-hint"
                                className="flex-1 min-w-0 min-h-11 bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl px-3 uppercase tracking-wider outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
                            />
                            <button
                                type="button"
                                onClick={() => setSubmittedCode(codeInput.trim().replace(/\s+/g, ""))}
                                disabled={!codeInput.trim() || useVip || (isQuoting && Boolean(submittedCode))}
                                className="min-h-11 px-4 rounded-xl border border-primary/50 text-primary text-xs font-bold cursor-pointer disabled:opacity-50 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                {isQuoting && submittedCode ? "Sprawdzam…" : "Zastosuj"}
                            </button>
                        </div>
                        <p
                            id="manual-discount-code-hint"
                            className={`text-xs ${submittedCode && quote?.codeError ? "text-danger-fg" : "text-on-surface-variant"}`}
                            aria-live="polite"
                        >
                            {useVip
                                ? "Przy rozliczeniu z pakietu VIP kod nie jest dostępny w panelu."
                                : submittedCode && quote?.codeError
                                    ? quote.codeError
                                    : customerType === "existing"
                                        ? "Limity i kody dedykowane sprawdzane dla wybranego klienta."
                                        : "Nowy klient / gość: działają tylko kody ogólne."}
                        </p>
                    </>
                )}
            </div>

            <div className="bg-surface-container-high/40 p-3.5 rounded-2xl border border-surface-container-high space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                    <div>
                        <label className="text-xs font-bold text-on-surface-variant block mb-1">Metoda płatności</label>
                        <select
                            value={paymentMethod}
                            onChange={(e) => setPaymentMethod(e.target.value as "ON_SITE" | "ONLINE")}
                            className="w-full bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl p-2 outline-none focus:border-primary"
                        >
                            <option value="ON_SITE">W salonie (Kasa / Karta)</option>
                            <option value="ONLINE">Online (karta, BLIK)</option>
                        </select>
                    </div>
                    <div className="flex items-end pb-1">
                        <label className="flex items-center gap-2 text-xs text-on-surface cursor-pointer select-none">
                            <Checkbox bare
                                checked={isPaid}
                                disabled={useVip && Boolean(vipBalance)}
                                onChange={(e) => setIsPaid(e.target.checked)}
                            />
                            <span className="font-bold">Oznacz jako opłacone</span>
                        </label>
                    </div>
                </div>

                <div>
                    <label className="text-xs font-bold text-on-surface-variant block mb-1">Notatka wewnętrzna</label>
                    <input
                        type="text"
                        placeholder="np. Klient z polecenia, prosił o krótkie boki..."
                        value={internalNotes}
                        onChange={(e) => setInternalNotes(e.target.value)}
                        className="w-full bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl p-2 outline-none focus:border-primary"
                    />
                </div>
            </div>

            <div className="pt-2 border-t border-surface-container-high/60 flex items-center justify-between">
                <div>
                    <div className="text-xs uppercase font-bold text-on-surface-variant">Razem:</div>
                    <div className="text-lg font-headline font-black text-primary flex items-center gap-2 tabular-nums">
                        {codeApplied && quote && <span className="text-xs font-normal line-through text-on-surface-variant">{formatPLN(quote.baseTotalPrice)}</span>}
                        <span>{formatPLN(totalPrice)}</span>
                        {isQuoting && <Loader2 className="w-3.5 h-3.5 animate-spin text-on-surface-variant" aria-label="Przeliczam cenę" />}
                        <span className="text-xs font-normal text-on-surface-variant">({totalDuration} min)</span>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="min-h-11 px-4 py-2 text-xs text-on-surface-variant hover:text-on-surface cursor-pointer"
                    >
                        Anuluj
                    </button>
                    <button
                        type="submit"
                        disabled={isSubmitting || selectedServiceIds.length === 0 || (needsOutOfHoursConfirm && !allowOutOfHours)}
                        className="inline-flex px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-black uppercase tracking-wider disabled:opacity-40 cursor-pointer shadow-lg shadow-primary/20 transition-[color,background-color,border-color,transform,scale,translate] min-h-11 items-center justify-center"
                    >
                        {isSubmitting ? "Zapisywanie..." : "Zarezerwuj wizytę"}
                    </button>
                </div>
            </div>
        </form>
    );
}
