"use client";

import { useState, useEffect, useRef, useTransition, Suspense, useMemo } from "react";
import Image from "next/image";
import { Avatar } from "@/lib/ui/Avatar";
import { DayPicker, DayButton } from "react-day-picker";
import { format } from "date-fns";
import { pl } from "date-fns/locale";
import { useSearchParams, useRouter } from "next/navigation";
import { motion } from "motion/react";
import Link from "next/link";
import { getAllServicesWithBarbers, getBarberDayDetails, createReservation, getCalendarMonthsData, getBookingConfig, addToWaitlistAction, previewBookingQuoteAction } from "./actions";
import { rescheduleReservationAction } from "@/app/(site)/profile/actions";
import { parseWarsawTimeToUTC } from "@/lib/calendar";
import { notify } from "@/lib/ui/notify";
import { ANY_BARBER_ID, resolveDefaultBarber } from "@/lib/booking/default-barber";
import { Users, TicketPercent, X } from "lucide-react";
import { BookingSummaryRail } from "./_components/BookingSummaryRail";
import { findComboSuggestion } from "@/lib/booking/combo-suggestion";
import { pickVipCoverage, vipCoverageForService } from "@/lib/membership/vip-benefit";
import { vipBookingNotes } from "@/lib/membership/vip-booking";
import { VipBalanceBar } from "@/lib/ui/VipBalanceBar";

/**
 * Funkcja pomocnicza pobierająca aktualny czas w strefie czasowej Warszawy.
 * @returns Obiekt zawierający rok, miesiąc, dzień, godzinę, minutę i dzień tygodnia w Warszawie.
 */
function getWarsawTime(): { year: number; month: number; day: number; hour: number; minute: number; dayOfWeek: number } {
    const now = new Date();
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "Europe/Warsaw",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        hour12: false,
    }).formatToParts(now);

    const getPart = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);

    const year = getPart("year");
    const month = getPart("month");
    const day = getPart("day");
    const hour = getPart("hour") % 24;
    const minute = getPart("minute");

    const dateObj = new Date(year, month - 1, day);
    const dayOfWeek = dateObj.getDay();

    return { year, month, day, hour, minute, dayOfWeek };
}

/**
 * Funkcja getInitialBookingDate wyznacza początkową datę rezerwacji.
 * Uwzględnia strefę czasową Warszawy, godzinę zamknięcia salonu (16:00) oraz dni wolne (weekendy).
 * Jeśli minęła godzina zamknięcia salonu (16:00), przenosi rezerwację na kolejny dzień roboczy.
 * Jeśli wypada w weekend (sobota, niedziela), przenosi na najbliższy poniedziałek.
 * @returns Początkowa dostępna data rezerwacji.
 */
function getInitialBookingDate(): Date {
    const { year, month, day, hour, minute } = getWarsawTime();
    const currentMinuteOfDay = hour * 60 + minute;
    const SALON_CLOSING_MINUTE = 960;

    const target = new Date(year, month - 1, day, 12, 0, 0);

    if (currentMinuteOfDay >= SALON_CLOSING_MINUTE) {
        target.setDate(target.getDate() + 1);
    }

    while (target.getDay() === 0 || target.getDay() === 6) {
        target.setDate(target.getDate() + 1);
    }

    return target;
}

export interface BarberItem {
    id: string;
    slug?: string;
    name: string;
    role?: string | null;
    imageUrl: string | null;
}

interface ServiceWithBarbers {
    id: string;
    name: string;
    price: number;
    discountedPrice?: number;
    promoBadge?: string;
    promoName?: string;
    duration: number;
    bufferTime?: number;
    description?: string | null;
    imageUrl?: string | null;
    category: string;
    barbers: BarberItem[];
    isAddon?: boolean;
    addonIds?: string[];
    isVipRefresh?: boolean;
    vipExcluded?: boolean;
    comboItemIds?: string[];
    offPeakOffers?: string[];
}

const ANY_BARBER = ANY_BARBER_ID;

/** Pusta lista barberów = usługę wykonuje cały zespół (spójnie z walk-inem i grafikiem). */
const isServiceOfferedBy = (service: { barbers: { id: string }[] }, barberId: string) =>
    !barberId || barberId === ANY_BARBER || service.barbers.length === 0 || service.barbers.some((b) => b.id === barberId);

type ServerQuote = {
    totalPrice: number;
    minPrice: number;
    maxPrice: number;
    totalDiscount: number;
    promotionNames: string[];
    vipFreeVisit: boolean;
    vipCoveredServiceName?: string | null;
    codeDiscount: number;
    codeSavings: number;
    replacedPromotionNames: string[];
    appliedCode: string | null;
    appliedCodeLabel: string | null;
    codeError: string | null;
};

const formatZl = (n: number) => `${n.toFixed(2).replace(".", ",").replace(",00", "")} zł`;

interface DayDetailsCacheItem {
    success: boolean;
    isWorking: boolean;
    reason: string | null;
    slots: string[];
    unavailableSlots: string[];
    pastSlots?: string[];
    allPassedForToday?: boolean;
    slotsUnavailableByDuration?: string[];
    slotsUnavailableByReservation?: string[];
}

const CATEGORY_LABELS: Record<string, string> = {
    ALL: "Wszystkie",
    HAIR: "Włosy",
    BEARD: "Broda",
    COMBO: "Pakiety",
    CARE: "Pielęgnacja",
};

/**
 * Komponent BookingContent renderuje interaktywny formularz rezerwacji wizyty w systemie Fresh Cut Barbershop.
 * Użytkownik może wybrać barbera, usługi, datę i godzinę wizyty, a następnie dokonać rezerwacji online lub na miejscu.
 * Zawiera logikę pobierania dostępnych barberów, usług, kalendarza i slotów czasowych oraz obsługę rezerwacji i zmiany terminu.
 * @returns Element JSX renderujący formularz rezerwacji wizyty.
 */
function BookingContent({ initialBarbers }: { initialBarbers: BarberItem[] }) {
    const searchParams = useSearchParams();
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const [redirecting, setRedirecting] = useState(false);
    const locked = isPending || redirecting;

    const rescheduleId = searchParams.get("reschedule") ?? searchParams.get("rescheduleId");
    const waitlistEntryId = searchParams.get("waitlist")?.trim() || undefined;
    const portfolioBarberParam = searchParams.get("ref") === "portfolio" ? searchParams.get("barber")?.trim() : undefined;
    const [barbers, setBarbers] = useState<BarberItem[]>(initialBarbers);
    const [allServices, setAllServices] = useState<ServiceWithBarbers[]>([]);
    const [selectedBarberId, setSelectedBarberId] = useState<string>("");
    const [favoriteNotice, setFavoriteNotice] = useState(false);
    const portfolioBarber =
        portfolioBarberParam ? barbers.find((b) => b.id === selectedBarberId && (b.slug === portfolioBarberParam.toLowerCase() || b.id === portfolioBarberParam)) : undefined;
    const [selectedServices, setSelectedServices] = useState<ServiceWithBarbers[]>([]);
    const [activeCategory, setActiveCategory] = useState<string>("ALL");

    const [selectedDate, setSelectedDate] = useState<Date | undefined>(getInitialBookingDate);
    const [visibleMonth, setVisibleMonth] = useState<Date>(getInitialBookingDate);

    const [calendarData, setCalendarData] = useState<Record<string, number | null>>({});

    const [availableSlots, setAvailableSlots] = useState<string[]>([]);
    const [bookedTimes, setBookedTimes] = useState<string[]>([]);
    const [pastSlots, setPastSlots] = useState<string[]>([]);
    const [allPassedForToday, setAllPassedForToday] = useState(false);
    const [slotsUnavailableByDuration, setSlotsUnavailableByDuration] = useState<string[]>([]);
    const [slotsUnavailableByReservation, setSlotsUnavailableByReservation] = useState<string[]>([]);
    const [selectedTime, setSelectedTime] = useState<string | null>(null);

    const [isWorkingDay, setIsWorkingDay] = useState(true);
    const [offReason, setOffReason] = useState<string | null>(null);
    const [isLoadingSlots, setIsLoadingSlots] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState<"ONLINE" | "ON_SITE">("ONLINE");
    const [useVipFreeVisit, setUseVipFreeVisit] = useState(true);
    const [codeInput, setCodeInput] = useState("");
    const [submittedCode, setSubmittedCode] = useState("");
    const [isWaitlistModalOpen, setIsWaitlistModalOpen] = useState(false);
    const [waitlistPreferredRange, setWaitlistPreferredRange] = useState<"ALL_DAY" | "MORNING" | "AFTERNOON">("ALL_DAY");
    const [isJoiningWaitlist, setIsJoiningWaitlist] = useState(false);

    const [bookingConfig, setBookingConfig] = useState<{
        bookingHorizonDays: number;
        allowOnlinePayment: boolean;
        allowOnSitePayment: boolean;
        hasNoShowStrikes: boolean;
        userStrikes: number;
        isBlocked: boolean;
        policy?: { minCancelHours: number; noShowFeeAmount: number; lateCancelFeeAmount: number };
        account?: { fullName: string; email: string | null; phone: string | null; phoneValid: boolean; marketingEmail: boolean; favoriteBarberId: string | null } | null;
        vipSubscription?: {
            planName: string;
            maxFreeVisits: number;
            usedFreeVisits: number;
            remainingFreeVisits: number;
            remainingRefreshes: number;
            refreshTotal: number;
            expiresAt: string;
        } | null;
    }>({
        bookingHorizonDays: 30,
        allowOnlinePayment: true,
        allowOnSitePayment: true,
        hasNoShowStrikes: false,
        userStrikes: 0,
        isBlocked: false,
        vipSubscription: null,
    });

    const summaryRef = useRef<HTMLDivElement>(null);
    const calendarSectionRef = useRef<HTMLDivElement>(null);
    const servicesSectionRef = useRef<HTMLDivElement>(null);
    /** Przewija do kroku tylko, gdy jego początek jest poza widokiem (nie zabiera klientowi kontekstu). */
    const scrollToStep = (el: HTMLElement | null) => {
        if (!el) return;
        const top = el.getBoundingClientRect().top;
        if (top < 64 || top > window.innerHeight * 0.6) el.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    /** Następny krok po wyborze barbera: usługi, a gdy są już wybrane – kalendarz. */
    const nextStepAfterBarber = (hasServices: boolean) =>
        requestAnimationFrame(() => scrollToStep(hasServices ? calendarSectionRef.current : servicesSectionRef.current));

    const dayDetailsCacheRef = useRef<Record<string, DayDetailsCacheItem>>({});

    const isAnyBarber = selectedBarberId === ANY_BARBER;
    const currentBarber = isAnyBarber
        ? { id: ANY_BARBER, name: "Dowolny barber", role: "Przydzielimy wolnego barbera", imageUrl: null }
        : barbers.find((b) => b.id === selectedBarberId);
    const [configLoaded, setConfigLoaded] = useState(false);
    const [quoteResult, setQuoteResult] = useState<{ key: string; quote: ServerQuote | null } | null>(null);
    const dateStr = selectedDate ? format(selectedDate, "yyyy-MM-dd") : "";

    const estimatedPrice = selectedServices.reduce((sum, s) => sum + (s.discountedPrice ?? s.price), 0);
    const totalDuration = selectedServices.reduce((sum, s) => sum + s.duration, 0);
    const totalBufferTime = selectedServices.reduce((sum, s) => sum + (s.bufferTime || 0), 0);
    const requiredBlock = totalDuration + totalBufferTime;

    useEffect(() => {
        async function loadInitialData() {
            const [barbersRes, servicesRes, configRes] = await Promise.all([
                Promise.resolve({ success: true, data: initialBarbers }),
                getAllServicesWithBarbers(),
                getBookingConfig()
            ]);

            setConfigLoaded(true);
            if (configRes && configRes.success) {
                setBookingConfig(configRes);
                if (!configRes.allowOnlinePayment && configRes.allowOnSitePayment) {
                    setPaymentMethod("ON_SITE");
                } else {
                    setPaymentMethod("ONLINE");
                }
            }

            let preselectedServices: typeof servicesRes.data = [];
            if (servicesRes.success && servicesRes.data.length > 0) {
                setAllServices(servicesRes.data);
                const rawServiceIds = searchParams.get("serviceIds")?.split(",").map((s) => s.trim()).filter(Boolean) || [];
                const singleServiceId = searchParams.get("serviceId");
                const targetIds = rawServiceIds.length > 0 ? rawServiceIds : (singleServiceId ? [singleServiceId] : []);
                if (targetIds.length > 0) {
                    preselectedServices = servicesRes.data.filter((s) => targetIds.includes(s.id));
                    if (preselectedServices.length > 0) setSelectedServices(preselectedServices);
                }
            }

            if (barbersRes.success && barbersRes.data.length > 0) {
                setBarbers(barbersRes.data);
                const urlBarber = (searchParams.get("barber") ?? searchParams.get("barberId"))?.trim();
                const legacy = urlBarber?.toLowerCase();
                const matched = urlBarber
                    ? barbersRes.data.find((b) => b.slug === legacy || b.id === urlBarber) ?? barbersRes.data.find((b) => b.name.trim().toLowerCase() === legacy)
                    : undefined;
                if (matched) setSelectedBarberId(matched.id);
                else if (urlBarber === ANY_BARBER) setSelectedBarberId(ANY_BARBER);
                else if (!searchParams.get("reschedule") && !searchParams.get("rescheduleId")) {
                    const def = resolveDefaultBarber({
                        barbers: barbersRes.data,
                        favoriteBarberId: configRes?.success ? configRes.account?.favoriteBarberId : null,
                        selectedServices: preselectedServices,
                    });
                    setSelectedBarberId(def.barberId);
                    setFavoriteNotice(def.notice === "FAVORITE_CANNOT_PERFORM");
                }
            }

            const urlDate = searchParams.get("date")?.trim();
            if (urlDate && /^\d{4}-\d{2}-\d{2}$/.test(urlDate)) {
                const [y, m, d] = urlDate.split("-").map(Number);
                const picked = new Date(y, m - 1, d, 12, 0, 0);
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                if (!Number.isNaN(picked.getTime()) && picked >= today) {
                    setSelectedDate(picked);
                    setVisibleMonth(picked);
                    const urlTime = searchParams.get("time")?.trim();
                    if (urlTime && /^\d{2}:\d{2}$/.test(urlTime)) setSelectedTime(urlTime);
                }
            }
        }
        loadInitialData();
    }, [searchParams, initialBarbers]);

    useEffect(() => {
        if (!selectedBarberId) return;
        async function loadCalendarData() {
            const baseYear = visibleMonth.getFullYear();
            const baseMonth = visibleMonth.getMonth() + 1;

            const data = await getCalendarMonthsData(selectedBarberId, baseYear, baseMonth, 3);
            if (cancelled) return;
            setCalendarData(data);
        }
        let cancelled = false;
        loadCalendarData();
        return () => {
            cancelled = true;
        };
    }, [selectedBarberId, visibleMonth]);

    const serviceKey = selectedServices.map((s) => s.id).sort().join(",");

    useEffect(() => {
        if (!selectedBarberId || !dateStr) return;
        if (isAnyBarber && !serviceKey) return;
        let isCancelled = false;

        const cacheKey = `${selectedBarberId}_${dateStr}_${requiredBlock || 30}${isAnyBarber ? `_${serviceKey}` : ""}`;

        if (dayDetailsCacheRef.current[cacheKey]) {
            const cached = dayDetailsCacheRef.current[cacheKey];
            setIsWorkingDay(cached.isWorking);
            setOffReason(cached.reason);
            setAvailableSlots(cached.slots);
            setBookedTimes(cached.unavailableSlots);
            setPastSlots(cached.pastSlots || []);
            setAllPassedForToday(Boolean(cached.allPassedForToday));
            setSlotsUnavailableByDuration(cached.slotsUnavailableByDuration || []);
            setSlotsUnavailableByReservation(cached.slotsUnavailableByReservation || []);
            setSelectedTime((prev) => (prev && cached.unavailableSlots.includes(prev) ? null : prev));
            setIsLoadingSlots(false);
            return;
        }

        async function fetchDayDetails() {
            setIsLoadingSlots(true);
            const res = await getBarberDayDetails(selectedBarberId, dateStr, requiredBlock || 30, isAnyBarber ? serviceKey.split(",") : []);
            if (isCancelled) return;

            if (res.success) {
                dayDetailsCacheRef.current[cacheKey] = res;
                setIsWorkingDay(res.isWorking);
                setOffReason(res.reason);
                setAvailableSlots(res.slots);
                setBookedTimes(res.unavailableSlots);
                setPastSlots(res.pastSlots || []);
                setAllPassedForToday(Boolean(res.allPassedForToday));
                setSlotsUnavailableByDuration(res.slotsUnavailableByDuration || []);
                setSlotsUnavailableByReservation(res.slotsUnavailableByReservation || []);
                setSelectedTime((prev) => (prev && res.unavailableSlots.includes(prev) ? null : prev));
            }
            setIsLoadingSlots(false);
        }

        fetchDayDetails();

        return () => {
            isCancelled = true;
        };
    }, [selectedBarberId, dateStr, requiredBlock, isAnyBarber, serviceKey]);

    const vipPlan = bookingConfig.vipSubscription ?? null;
    const vipBalance = vipPlan ? { fullServicesRemaining: vipPlan.remainingFreeVisits, refreshServicesRemaining: vipPlan.remainingRefreshes } : null;
    const vipCoverage =
        vipBalance && selectedServices.length > 0
            ? pickVipCoverage(
                selectedServices.map((s) => ({ id: s.id, name: s.name, price: s.discountedPrice ?? s.price, isAddon: Boolean(s.isAddon), isVipRefresh: Boolean(s.isVipRefresh), vipExcluded: Boolean(s.vipExcluded) })),
                vipBalance
            )
            : null;
    const vipApplicable = Boolean(vipCoverage?.ok);
    const vipNotes = vipCoverage ? vipBookingNotes(vipCoverage, selectedServices.filter((s) => !s.isAddon).length) : [];
    /** Cena przed wyceną z serwera, gdy pakiet pokrywa usługę (serwer potwierdza ją po wyborze godziny). */
    const vipEstimatedPrice = vipCoverage?.ok ? Math.max(0, estimatedPrice - vipCoverage.line.price) : null;
    const vipPoolLabel = vipPlan
        ? [
            vipPlan.remainingFreeVisits > 0 ? `${vipPlan.remainingFreeVisits} ${vipPlan.remainingFreeVisits === 1 ? "wizyta" : vipPlan.remainingFreeVisits < 5 ? "wizyty" : "wizyt"}` : null,
            vipPlan.remainingRefreshes > 0 ? `${vipPlan.remainingRefreshes} ${vipPlan.remainingRefreshes === 1 ? "odświeżenie" : "odświeżenia"}` : null,
        ]
            .filter(Boolean)
            .join(" · ")
        : "";
    const vipRequested = useVipFreeVisit && vipApplicable;

    const quoteKey =
        selectedTime && serviceKey && dateStr && selectedBarberId && !rescheduleId
            ? `${selectedBarberId}|${dateStr}|${selectedTime}|${serviceKey}|${vipRequested ? 1 : 0}|${submittedCode}`
            : null;
    useEffect(() => {
        if (!quoteKey || !selectedTime) return;
        let alive = true;
        const t = window.setTimeout(() => {
            previewBookingQuoteAction({ serviceIds: serviceKey.split(","), barberId: selectedBarberId, date: dateStr, time: selectedTime, useVipFreeVisit: vipRequested, discountCode: submittedCode || undefined })
                .then((res) => {
                    if (alive) setQuoteResult({ key: quoteKey, quote: res.success ? res : null });
                })
                .catch(() => alive && setQuoteResult({ key: quoteKey, quote: null }));
        }, 200);
        return () => {
            alive = false;
            window.clearTimeout(t);
        };
    }, [quoteKey, selectedTime, serviceKey, dateStr, selectedBarberId, vipRequested, submittedCode]);
    const serverQuote = quoteResult && quoteResult.key === quoteKey ? quoteResult.quote : null;
    const isQuoting = Boolean(quoteKey) && quoteResult?.key !== quoteKey;
    const anyNeedsServices = isAnyBarber && !serviceKey;
    const slotsForView = anyNeedsServices ? [] : availableSlots;
    const offReasonView = anyNeedsServices ? "Wybierz usługi, aby zobaczyć wolne terminy u dowolnego barbera." : offReason;

    useEffect(() => {
        if (selectedTime && selectedServices.length > 0) {
            setTimeout(() => {
                summaryRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }, 100);
        }
    }, [selectedTime, selectedServices]);

    const toggleService = (service: ServiceWithBarbers) => {
        const isOffered = isServiceOfferedBy(service, selectedBarberId);
        if (!isOffered) return;

        setSelectedServices((prev) => {
            const isSelected = prev.some((s) => s.id === service.id);
            if (isSelected) {
                const remaining = prev.filter((s) => s.id !== service.id);
                const allowedAddons = new Set(remaining.filter((s) => !s.isAddon).flatMap((s) => s.addonIds ?? []));
                return remaining.filter((s) => !s.isAddon || allowedAddons.has(s.id));
            }
            if (service.isAddon) return [...prev, service];

            let newSelection = [...prev];

            if (service.category === "HAIR") {
                newSelection = newSelection.filter(s => s.category !== "HAIR" && s.category !== "COMBO");
            } else if (service.category === "BEARD") {
                newSelection = newSelection.filter(s => s.category !== "BEARD" && s.category !== "COMBO");
            } else if (service.category === "COMBO") {
                newSelection = newSelection.filter(s => s.category !== "COMBO" && s.category !== "HAIR" && s.category !== "BEARD");
            }

            const updated = [...newSelection, service];

            if (selectedTime && updated.length > 0) {
                setTimeout(() => {
                    summaryRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                }, 100);
            }

            return updated;
        });
    };

    const handleSelectTime = (time: string) => {
        if (selectedTime === time) {
            setSelectedTime(null);
        } else {
            setSelectedTime(time);
        }
    };

    const totalPrice = serverQuote ? serverQuote.totalPrice : estimatedPrice;

    const comboSuggestion = findComboSuggestion(
        selectedServices.filter((s) => !s.isAddon),
        allServices.filter((s) => s.category === "COMBO" && isServiceOfferedBy(s, selectedBarberId))
    );
    const applyComboSuggestion = (comboId: string, replaceIds: string[]) => {
        const combo = allServices.find((s) => s.id === comboId);
        if (!combo) return;
        setSelectedServices((prev) => {
            const remaining = [...prev.filter((s) => !replaceIds.includes(s.id)), combo];
            const allowedAddons = new Set(remaining.filter((s) => !s.isAddon).flatMap((s) => s.addonIds ?? []));
            return remaining.filter((s) => !s.isAddon || allowedAddons.has(s.id));
        });
        setSelectedTime(null);
        notify.success(`Wybrano pakiet: ${combo.name}.`);
    };
    const priceRange = serverQuote && serverQuote.maxPrice > serverQuote.minPrice ? serverQuote : null;
    const vipActive = vipRequested && serverQuote?.vipFreeVisit !== false;
    const vipCoveredName = serverQuote?.vipCoveredServiceName ?? (vipCoverage?.ok ? vipCoverage.line.name : null);
    const codeApplied = Boolean(serverQuote?.appliedCode && serverQuote.codeDiscount > 0);
    const vipCoversAll = (vipActive || codeApplied) && (serverQuote?.maxPrice ?? 1) <= 0;
    const priceChanged = Boolean(serverQuote && !serverQuote.vipFreeVisit && !codeApplied && Math.abs(serverQuote.totalPrice - estimatedPrice) > 0.009 && !priceRange);
    const account = bookingConfig.account ?? null;
    const needsAccount = configLoaded && !rescheduleId && !account;
    const needsPhone = Boolean(account && !account.phoneValid && !rescheduleId);

    /** Brakujący krok: komunikat + przewinięcie do niego. */
    const missingStep = (): { message: string; go: () => void } | null => {
        if (selectedServices.length === 0) return { message: "Wybierz usługę.", go: () => scrollToStep(servicesSectionRef.current) };
        if (!selectedBarberId) return { message: "Wybierz barbera.", go: () => window.scrollTo({ top: 0, behavior: "smooth" }) };
        if (!selectedDate || !selectedTime) return { message: "Wybierz dzień i godzinę wizyty.", go: () => scrollToStep(calendarSectionRef.current) };
        return null;
    };
    const guideToMissingStep = (): boolean => {
        const step = missingStep();
        if (!step) return false;
        notify.info(step.message, { id: "booking-missing-step" });
        step.go();
        return true;
    };

    const handleBooking = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (guideToMissingStep()) return;
        if (needsAccount) return void router.push("/login?redirect=/reservations");
        if (needsPhone) return void router.push("/profile/settings?uzupelnij=telefon");
        if (!selectedDate || !selectedTime || selectedServices.length === 0 || !selectedBarberId) return;

        const dateFormatted = format(selectedDate, "yyyy-MM-dd");
        const slotUtc = parseWarsawTimeToUTC(dateFormatted, selectedTime);
        if (slotUtc.getTime() <= Date.now()) {
            notify.error("Wybrany termin już minął. Wybierz termin w przyszłości.");
            return;
        }

        startTransition(async () => {
            if (rescheduleId) {
                const res = await rescheduleReservationAction({
                    reservationId: rescheduleId,
                    newDate: format(selectedDate, "yyyy-MM-dd"),
                    newTime: selectedTime,
                });

                if (res.success) {
                    router.push("/profile/appointments?rescheduled=true");
                } else {
                    notify.error(res.message);
                }
                return;
            }

            const res = await createReservation({
                date: format(selectedDate, "yyyy-MM-dd"),
                time: selectedTime,
                serviceIds: selectedServices.map((s) => s.id),
                barberId: selectedBarberId,
                paymentMethod: paymentMethod,
                useVipFreeVisit: vipRequested,
                discountCode: codeApplied ? (serverQuote?.appliedCode ?? undefined) : undefined,
                waitlistEntryId,
            });

            if (res.success && res.reservationId) {
                if (res.checkoutUrl) {
                    setRedirecting(true);
                    window.location.href = res.checkoutUrl;
                } else {
                    router.push(`/reservations/success?id=${res.reservationId}`);
                }
            } else if (res.requiresAuth) {
                router.push("/login?redirect=/reservations");
            } else if ("error" in res && res.error === "DISCOUNT_CODE") {
                notify.error(res.message);
                setSubmittedCode("");
            } else if ("error" in res && res.error === "PHONE_REQUIRED") {
                notify.error(res.message);
                router.push("/profile/settings?uzupelnij=telefon");
            } else {
                notify.error(res.message);
            }
        });
    };

    const primaryServices = useMemo(() => allServices.filter((s) => !s.isAddon), [allServices]);
    const categories = useMemo(() => ["ALL", ...Array.from(new Set(primaryServices.map((s) => s.category)))], [primaryServices]);
    const filteredServices = primaryServices.filter(s => activeCategory === "ALL" || s.category === activeCategory);
    const availableAddons = useMemo(() => {
        const ids = new Set(selectedServices.filter((s) => !s.isAddon).flatMap((s) => s.addonIds ?? []));
        return allServices.filter((s) => s.isAddon && ids.has(s.id));
    }, [allServices, selectedServices]);

    return (
        <div className="pt-8 sm:pt-10 pb-16 px-4 md:px-8 max-w-360 mx-auto min-h-screen text-on-surface">
            {bookingConfig.isBlocked && (
                <div className="mb-6 p-4 rounded-xl bg-error/15 border border-error/40 flex items-start gap-3 text-sm text-error">
                    <span className="text-xl">⚠️</span>
                    <div>
                        <p className="font-bold">Twoje konto jest zablokowane</p>
                        <p className="text-xs opacity-90 mt-0.5">
                            Masz za dużo nieobecności bez odwołania, więc rezerwacja online jest zablokowana. Zadzwoń do salonu, a odblokujemy konto.
                        </p>
                    </div>
                </div>
            )}

            {rescheduleId && (
                <div className="mb-6 p-4 rounded-xl bg-primary/10 border border-primary/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <span className="text-on-surface">
                        Zmieniasz termin istniejącej rezerwacji. Wybierz nową datę oraz godzinę poniżej.
                    </span>
                    <button
                        type="button"
                        onClick={() => router.push("/profile/appointments")}
                        className="text-primary font-bold uppercase tracking-wider text-xs hover:underline cursor-pointer self-start sm:self-auto shrink-0"
                    >
                        Anuluj zmianę
                    </button>
                </div>
            )}

            <motion.div
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, ease: [0.21, 0.47, 0.32, 0.98] }}
                className="mb-8"
            >
                <span className="text-primary font-label text-xs tracking-[0.25em] uppercase block mb-1">
                    Rezerwacja
                </span>
                <h1 className="text-3xl md:text-5xl font-headline font-extrabold tracking-tighter text-on-surface mb-6">
                    Wybierz barbera i usługi
                </h1>

                {vipPlan && !rescheduleId && (
                    <VipBalanceBar
                        vip={{ planName: vipPlan.planName, fullRemaining: vipPlan.remainingFreeVisits, refreshRemaining: vipPlan.remainingRefreshes, refreshTotal: vipPlan.refreshTotal, until: vipPlan.expiresAt }}
                        className="mb-4 max-w-3xl"
                        testId="booking-vip-balance"
                    />
                )}
                {portfolioBarber && (
                    <p role="status" data-testid="portfolio-barber-chip" className="mb-3 inline-flex items-center gap-2 min-h-11 px-4 rounded-xl border border-primary/40 bg-primary/10 text-sm text-on-surface">
                        Wybrany barber: <strong>{portfolioBarber.name}</strong>
                        <span className="text-on-surface-variant">(z portfolio)</span>
                    </p>
                )}
                {favoriteNotice && (
                    <p role="status" className="mb-3 text-sm text-on-surface-variant">
                        Twój ulubiony barber nie wykonuje wybranych usług. Wybraliśmy „Dowolny barber”.
                    </p>
                )}
                <div role="radiogroup" aria-label="Wybór barbera" className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))]">
                    {!rescheduleId && barbers.length > 1 && (
                        <button
                            type="button"
                            role="radio"
                            aria-checked={isAnyBarber}
                            onClick={() => {
                                setSelectedBarberId(ANY_BARBER);
                                setFavoriteNotice(false);
                                setSelectedTime(null);
                                nextStepAfterBarber(selectedServices.length > 0);
                            }}
                            className={`p-3.5 min-h-11 rounded-2xl flex items-center gap-4 cursor-pointer border text-left transition-all duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${isAnyBarber ? "bg-primary/10 border-primary shadow-lg shadow-primary/10" : "bg-background border-surface-container-highest text-on-surface-variant hover:border-primary/40"
                                }`}
                        >
                            <span aria-hidden className="w-16 h-16 shrink-0 rounded-full bg-surface-container-high border border-surface-container-highest flex items-center justify-center text-primary">
                                <Users className="w-7 h-7" />
                            </span>
                            <span>
                                <span className={`block font-bold text-base ${isAnyBarber ? "text-primary" : "text-on-surface"}`}>Dowolny barber</span>
                                <span className="block text-xs text-on-surface-variant/70">Najwięcej wolnych terminów – przydzielimy barbera</span>
                            </span>
                        </button>
                    )}
                    {barbers.map((barber) => {
                        const isSelected = selectedBarberId === barber.id;
                        return (
                            <div
                                key={barber.id}
                                role="radio"
                                aria-checked={isSelected}
                                tabIndex={0}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        (e.currentTarget as HTMLDivElement).click();
                                    }
                                }}
                                onClick={() => {
                                    setSelectedBarberId(barber.id);
                                    setFavoriteNotice(false);
                                    const kept = selectedServices.filter((s) => isServiceOfferedBy(s, barber.id));
                                    setSelectedServices(kept);
                                    setSelectedTime(null);
                                    nextStepAfterBarber(kept.length > 0);
                                }}
                                className={`p-3.5 rounded-2xl flex items-center gap-4 cursor-pointer border transition-all duration-200 active:scale-[0.98] transform-gpu focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${isSelected
                                    ? "bg-primary/10 border-primary shadow-lg shadow-primary/10"
                                    : "bg-background border-surface-container-highest text-on-surface-variant hover:border-primary/40"
                                    }`}
                            >
                                <Avatar seed={barber.id} src={barber.imageUrl} name={barber.name} size="xl" />
                                <div>
                                    <p className={`font-bold text-base ${isSelected ? "text-primary" : "text-on-surface"}`}>
                                        {barber.name}
                                    </p>
                                    {barber.role && <p className="text-xs text-on-surface-variant/70">{barber.role}</p>}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </motion.div>

            <div inert={locked} aria-busy={locked} className={`grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_22rem] gap-8 items-start min-h-svh ${locked ? "opacity-80" : ""}`}>
                <div className="min-w-0 flex flex-col gap-6">
                    <motion.div
                        initial={{ opacity: 0, y: 24 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.5, delay: 0.1, ease: [0.21, 0.47, 0.32, 0.98] }}
                        className={`order-2 space-y-6 scroll-mt-24 ${configLoaded ? "" : "hidden"}`}
                    >
                        <div ref={calendarSectionRef} className="bg-background rounded-2xl p-6 shadow-2xl relative border border-surface-container-highest/50">
                            {!selectedBarberId ? (
                                <div className="h-64 flex flex-col items-center justify-center text-center p-6 opacity-60">
                                    <span className="text-4xl mb-4">✂️</span>
                                    <p className="font-bold text-lg mb-2">Wybierz barbera</p>
                                    <p className="text-sm">Aby zobaczyć dostępne terminy, musisz najpierw wybrać barbera z listy powyżej.</p>
                                </div>
                            ) : (
                                <DayPicker
                                    mode="single"
                                    selected={selectedDate}
                                    onSelect={(date) => { if (date) setSelectedDate(date); }}
                                    month={visibleMonth}
                                    onMonthChange={setVisibleMonth}
                                    locale={pl}
                                    showOutsideDays={false}
                                    disabled={[
                                        (date) => {
                                            const dateKey = format(date, "yyyy-MM-dd");
                                            const { year, month, day: tDay, hour, minute } = getWarsawTime();
                                            const todayKey = `${year}-${String(month).padStart(2, "0")}-${String(tDay).padStart(2, "0")}`;

                                            if (dateKey < todayKey) return true;
                                            if (dateKey === todayKey && (hour * 60 + minute) >= 960) return true;

                                            const maxDate = new Date(year, month - 1, tDay);
                                            maxDate.setDate(maxDate.getDate() + (bookingConfig.bookingHorizonDays || 30));
                                            const maxDateKey = `${maxDate.getFullYear()}-${String(maxDate.getMonth() + 1).padStart(2, "0")}-${String(maxDate.getDate()).padStart(2, "0")}`;
                                            if (dateKey > maxDateKey) return true;

                                            const val = calendarData[dateKey];
                                            if (val === null) return true;
                                            if (val === undefined) {
                                                const day = date.getDay();
                                                if (day === 0 || day === 6) return true;
                                            }

                                            return false;
                                        }
                                    ]}
                                    modifiers={{
                                        dayOff: (date) => {
                                            const dateKey = format(date, "yyyy-MM-dd");
                                            const val = calendarData[dateKey];
                                            if (val === null) return true;
                                            if (val === undefined) {
                                                const day = date.getDay();
                                                return day === 0 || day === 6;
                                            }
                                            return false;
                                        },
                                        occupancyHigh: (date) => {
                                            const val = calendarData[format(date, "yyyy-MM-dd")];
                                            return val !== undefined && val !== null && val >= 80;
                                        },
                                        occupancyMediumHigh: (date) => {
                                            const val = calendarData[format(date, "yyyy-MM-dd")];
                                            return val !== undefined && val !== null && val >= 60 && val < 80;
                                        },
                                        occupancyMediumLow: (date) => {
                                            const val = calendarData[format(date, "yyyy-MM-dd")];
                                            return val !== undefined && val !== null && val >= 40 && val < 60;
                                        },
                                        occupancyLow: (date) => {
                                            const val = calendarData[format(date, "yyyy-MM-dd")];
                                            return val !== undefined && val !== null && val >= 20 && val < 40;
                                        },
                                        occupancyEmpty: (date) => {
                                            const day = date.getDay();
                                            const dateKey = format(date, "yyyy-MM-dd");
                                            const val = calendarData[dateKey];
                                            if (day === 0 || day === 6) return false;
                                            return val !== undefined && val !== null && val < 20;
                                        },
                                    }}
                                    modifiersClassNames={{
                                        dayOff: "!text-danger-fg !opacity-80 line-through bg-danger-bg !rounded-xl pointer-events-none",
                                        occupancyHigh: "occupancy-high",
                                        occupancyMediumHigh: "occupancy-medium-high",
                                        occupancyMediumLow: "occupancy-medium-low",
                                        occupancyLow: "occupancy-low",
                                        occupancyEmpty: "occupancy-empty",
                                    }}
                                    components={{
                                        DayButton: (props) => <DayButton {...props} data-day={format(props.day.date, "yyyy-MM-dd")} />,
                                    }}
                                    classNames={{
                                        root: "w-full",
                                        months: "w-full",
                                        month: "space-y-4 w-full",
                                        month_caption: "flex justify-center pt-1 relative items-center mb-4 w-full",
                                        caption_label: "text-2xl font-headline font-bold capitalize text-on-surface",
                                        nav: "space-x-1 flex items-center absolute right-0 left-0 justify-between px-2 pointer-events-none",
                                        button_previous: "rdp-button_previous p-2 rounded-lg bg-surface-container-highest hover:bg-surface-bright transition-colors text-primary pointer-events-auto cursor-pointer z-10",
                                        button_next: "rdp-button_next p-2 rounded-lg bg-surface-container-highest hover:bg-surface-bright transition-colors text-primary pointer-events-auto cursor-pointer z-10",
                                        month_grid: "w-full border-collapse space-y-1",
                                        weekdays: "grid grid-cols-7 gap-1 text-center mb-3 w-full",
                                        weekday: "text-xs uppercase tracking-wider text-on-surface-variant font-semibold w-full [&:nth-child(6)]:text-danger-fg [&:nth-child(7)]:text-danger-fg",
                                        week: "grid grid-cols-7 gap-1 w-full mt-2",
                                        day: "h-12 xl:h-14 flex items-center justify-center p-0.5 relative focus-within:relative focus-within:z-20 w-full",
                                        day_button: "h-full w-full flex items-center justify-center text-base cursor-pointer hover:bg-surface-container-highest rounded-xl transition-all",
                                        selected: "!bg-primary !text-on-primary font-bold shadow-md shadow-primary/20 scale-105 hover:bg-primary !rounded-xl",
                                        outside: "invisible pointer-events-none",
                                        disabled: "!bg-transparent text-on-surface-variant/20 opacity-30 cursor-not-allowed hover:bg-transparent line-through pointer-events-none",
                                    }}
                                />
                            )}
                        </div>
                        {selectedBarberId && (
                            <div className="bg-background rounded-2xl p-6 shadow-xl border border-surface-container-highest/50 animate-in fade-in slide-in-from-top-2">
                                <div className="flex justify-between items-center mb-4">
                                    <div>
                                        <h2 className="text-xs font-label uppercase tracking-widest text-primary">Godzina wizyty</h2>
                                        <p className="text-xs text-on-surface-variant/70 mt-1">
                                            {selectedServices.length > 0 ? (
                                                <>Czas wybranej usługi: <span className="text-primary font-semibold">{totalDuration} min</span></>
                                            ) : (
                                                <span className="italic text-on-surface-variant">Wybierz godzinę lub najpierw zaznacz usługi</span>
                                            )}
                                        </p>
                                    </div>
                                    {!isWorkingDay && <span className="text-xs text-danger-fg font-medium">{offReason}</span>}
                                </div>

                                {allPassedForToday && (
                                    <div className="mb-4 p-3.5 rounded-xl bg-surface-container/90 border border-outline-variant/30 text-xs text-on-surface-variant flex items-center gap-2.5">
                                        <span className="text-primary text-sm font-bold">ℹ️</span>
                                        <span>Godziny przyjęć na ten dzień już minęły. Wybierz kolejną datę w kalendarzu.</span>
                                    </div>
                                )}

                                {isLoadingSlots ? (
                                    <div className="py-8 flex flex-col items-center justify-center text-center opacity-70 space-y-2">
                                        <span className="text-2xl animate-spin">⏳</span>
                                        <p className="text-xs text-on-surface-variant font-medium">Wczytuję dostępne godziny...</p>
                                    </div>
                                ) : slotsForView.length === 0 ? (
                                    <p className={`text-sm py-2 ${anyNeedsServices ? "text-on-surface-variant" : "text-danger-fg"}`}>{offReasonView || "Brak wolnych terminów w tym dniu."}</p>
                                ) : (
                                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                                        {slotsForView.map((time) => {
                                            const isPast = pastSlots.includes(time);
                                            const isBooked = bookedTimes.includes(time);
                                            const isUnavailableByDuration = slotsUnavailableByDuration.includes(time);
                                            const isSelected = selectedTime === time;

                                            return (
                                                <div key={time} className="relative group">
                                                    <button
                                                        type="button"
                                                        data-testid="slot-tile"
                                                        disabled={isBooked || isPast}
                                                        title={
                                                            isPast
                                                                ? "Ten termin już minął"
                                                                : isUnavailableByDuration
                                                                    ? "Zbyt krótki przedział czasowy na wybrane usługi"
                                                                    : isBooked
                                                                        ? "Termin zajęty"
                                                                        : undefined
                                                        }
                                                        onClick={() => handleSelectTime(time)}
                                                        className={`py-3 px-2 rounded-xl transition-all duration-150 transform-gpu active:scale-95 font-semibold border text-sm flex items-center justify-center w-full relative ${isSelected
                                                            ? "bg-primary text-on-primary border-primary shadow-lg shadow-primary/20 scale-[1.02] font-bold ring-2 ring-primary/50"
                                                            : isPast
                                                                ? "bg-surface-container/40 text-on-surface-variant/20 border-transparent cursor-not-allowed line-through select-none"
                                                                : isUnavailableByDuration
                                                                    ? "bg-surface-container-high/60 text-on-surface-variant/70 border-warning-border hover:border-warning-border cursor-not-allowed"
                                                                    : isBooked
                                                                        ? "bg-surface-container/40 text-on-surface-variant/20 border-transparent cursor-not-allowed line-through select-none"
                                                                        : "bg-surface-container-high text-on-surface border-outline-variant/40 hover:border-primary hover:bg-surface-container-highest cursor-pointer"
                                                            }`}
                                                    >
                                                        {time}
                                                        {isUnavailableByDuration && <span className="absolute top-0.5 right-0.5 text-warning-fg text-xs leading-none">⏱️</span>}
                                                    </button>
                                                    {isUnavailableByDuration && (
                                                        <div className="absolute left-1/2 -translate-x-1/2 -top-14 bg-surface-container-highest text-on-surface text-xs px-3 py-2 rounded-lg whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 border border-surface-container-highest shadow-xl">
                                                            Zbyt krótki przedział czasowy na wybrane usługi
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}

                                <div className="mt-4 pt-3 border-t border-surface-container-highest/40 flex flex-col items-center gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => setIsWaitlistModalOpen(true)}
                                        className="text-xs font-bold text-primary hover:underline flex items-center gap-2 cursor-pointer py-1.5 px-3 rounded-lg hover:bg-primary/10 transition-colors"
                                    >
                                        <span>🔔</span>
                                        <span>Nie ma pasującej godziny? Zapisz się do kolejki</span>
                                    </button>
                                    <span className="text-xs text-on-surface-variant/70 text-center">
                                        Gdy ktoś odwoła wizytę tego dnia, dostaniesz e-mail i powiadomienie.
                                    </span>
                                </div>
                            </div>
                        )}
                    </motion.div>

                    <div className="contents">
                        <div ref={servicesSectionRef} className="order-1 scroll-mt-24 bg-background rounded-2xl p-6 shadow-xl border border-surface-container-highest/50">
                            <div className="flex justify-between items-center mb-4">
                                <h2 className="text-xs font-label uppercase tracking-widest text-primary">
                                    Wybierz usługi
                                </h2>
                                <span className="text-xs text-on-surface-variant/60">Wybrano: {selectedServices.length}</span>
                            </div>

                            {allServices.length > 0 && (
                                <div className="flex gap-2 overflow-x-auto pb-3 mb-4 scrollbar-hide">
                                    {categories.map((cat) => (
                                        <button
                                            key={cat}
                                            type="button"
                                            onClick={() => setActiveCategory(cat)}
                                            className={`px-4 py-1.5 rounded-full text-xs font-bold tracking-wider uppercase whitespace-nowrap transition-all border cursor-pointer active:scale-95 ${activeCategory === cat
                                                ? "bg-primary text-on-primary border-primary"
                                                : "bg-surface-container border-outline-variant/30 text-on-surface-variant hover:text-primary hover:border-primary/50"
                                                }`}
                                        >
                                            {CATEGORY_LABELS[cat] || cat}
                                        </button>
                                    ))}
                                </div>
                            )}

                            {comboSuggestion && (
                                <div role="status" className="mb-4 rounded-xl border border-primary/40 bg-primary/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
                                    <p className="text-sm text-on-surface min-w-0">
                                        <strong>{comboSuggestion.combo.name}</strong> w pakiecie: {formatZl(comboSuggestion.comboPrice)} zamiast {formatZl(comboSuggestion.separateTotal)}{" "}
                                        <span className="text-primary font-semibold">(oszczędzasz {formatZl(comboSuggestion.savings)})</span>
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => applyComboSuggestion(comboSuggestion.combo.id, comboSuggestion.replaceIds)}
                                        className="inline-flex min-h-11 px-4 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold uppercase tracking-wider cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background transition-colors items-center justify-center"
                                    >
                                        Zamień na pakiet
                                    </button>
                                </div>
                            )}

                            {allServices.length > 0 && (
                                <div className="space-y-6">
                                    {["COMBO", "HAIR", "BEARD", "CARE"].map((catKey) => {
                                        if (activeCategory !== "ALL" && activeCategory !== catKey) return null;

                                        const categoryServices = filteredServices.filter((s) => s.category === catKey);
                                        if (categoryServices.length === 0) return null;

                                        return (
                                            <div key={catKey} className="space-y-3">
                                                <h3 className="text-xs font-label uppercase tracking-wider text-on-surface-variant border-b border-surface-container-highest pb-2">
                                                    {CATEGORY_LABELS[catKey] || catKey}
                                                </h3>
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                    {categoryServices.map((service) => {
                                                        const isOffered = isServiceOfferedBy(service, selectedBarberId);
                                                        const isSelected = selectedServices.some((s) => s.id === service.id);
                                                        const vipBenefit = vipBalance
                                                            ? vipCoverageForService({ isAddon: Boolean(service.isAddon), isVipRefresh: Boolean(service.isVipRefresh), vipExcluded: Boolean(service.vipExcluded) }, vipBalance)
                                                            : null;

                                                        let isTooLongForTimeSlot = false;
                                                        if (selectedTime && selectedBarberId) {
                                                            const serviceBlock = service.duration + (service.bufferTime || 0);
                                                            const timeIndex = availableSlots.indexOf(selectedTime);
                                                            if (timeIndex !== -1) {
                                                                let consecutiveFreeSlots = 0;
                                                                for (let i = timeIndex; i < availableSlots.length; i++) {
                                                                    const slotTime = availableSlots[i];
                                                                    if (slotsUnavailableByReservation.includes(slotTime)) break;
                                                                    consecutiveFreeSlots++;
                                                                }
                                                                const maxAvailableMinutes = consecutiveFreeSlots * 15;
                                                                if (serviceBlock > maxAvailableMinutes) {
                                                                    isTooLongForTimeSlot = true;
                                                                }
                                                            }
                                                        }

                                                        const isDisabled = !isOffered || isTooLongForTimeSlot;

                                                        return (
                                                            <div
                                                                key={service.id}
                                                                data-testid="service-card"
                                                                data-disabled={isDisabled ? "true" : undefined}
                                                                onClick={() => {
                                                                    if (!isDisabled) toggleService(service);
                                                                }}
                                                                className={`p-3 rounded-xl border transition-all duration-200 transform-gpu active:scale-[0.99] flex flex-col justify-between gap-2 ${isDisabled
                                                                    ? "bg-modal-backdrop border-surface-container-high opacity-50 cursor-not-allowed grayscale"
                                                                    : isSelected
                                                                        ? "bg-primary/10 border-primary text-on-surface cursor-pointer"
                                                                        : "bg-surface-container-high/40 border-surface-container-highest text-on-surface-variant hover:border-primary/40 cursor-pointer"
                                                                    }`}
                                                            >
                                                                <div className="flex items-start gap-3">
                                                                    {service.imageUrl && (
                                                                        <div className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-background border border-surface-container-highest">
                                                                            <Image src={service.imageUrl} alt={service.name} fill sizes="48px" className="object-cover" />
                                                                        </div>
                                                                    )}

                                                                    <div className="flex-1 min-w-0 pr-1">
                                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                                            <p className={`font-bold text-sm leading-snug ${isSelected && !isDisabled ? "text-primary" : "text-on-surface"}`}>
                                                                                {service.name}
                                                                            </p>
                                                                            {vipBenefit && (
                                                                                <span className="text-xs font-black uppercase tracking-wider px-1.5 py-0.5 rounded-lg bg-primary text-on-primary" data-testid="booking-vip-badge">
                                                                                    {vipBenefit === "REFRESH_SERVICE" ? "VIP · odświeżenie" : "VIP"}
                                                                                </span>
                                                                            )}
                                                                            {!isOffered && selectedBarberId && (
                                                                                <span className="text-xs uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-surface-container-highest text-on-surface-variant/80">
                                                                                    Niedostępna
                                                                                </span>
                                                                            )}
                                                                            {isTooLongForTimeSlot && selectedTime && (
                                                                                <span className="text-xs text-warning-fg font-medium flex items-center gap-1 bg-warning-bg px-1.5 py-0.5 rounded">
                                                                                    ⏱️ Za długa dla wybranej godziny
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                        {service.description && (
                                                                            <p className="text-xs text-on-surface-variant/70 mt-0.5 line-clamp-2 leading-relaxed">
                                                                                {service.description}
                                                                            </p>
                                                                        )}
                                                                        <p className="text-xs text-primary/80 mt-1 font-medium">⏱ {service.duration} min</p>
                                                                    </div>

                                                                    <div className="text-right shrink-0 flex flex-col items-end">
                                                                        {service.discountedPrice !== undefined ? (
                                                                            <>
                                                                                <span className="text-xs text-on-surface-variant/70 line-through">
                                                                                    {service.price} zł
                                                                                </span>
                                                                                <span className="font-bold text-base text-primary whitespace-nowrap">
                                                                                    {service.discountedPrice} zł
                                                                                </span>
                                                                                {service.promoBadge && (
                                                                                    <span className="text-xs bg-danger-solid text-on-danger font-bold px-1.5 py-0.5 rounded-lg mt-0.5">
                                                                                        {service.promoBadge}
                                                                                    </span>
                                                                                )}
                                                                            </>
                                                                        ) : (
                                                                            <p className="font-bold text-base text-on-surface whitespace-nowrap">{service.price} zł</p>
                                                                        )}
                                                                        {vipBenefit && <span className="text-xs font-semibold text-primary mt-0.5 whitespace-nowrap">w pakiecie</span>}
                                                                        {service.offPeakOffers?.map((offer) => (
                                                                            <span key={offer} className="text-xs text-success mt-0.5 whitespace-nowrap">
                                                                                {offer}
                                                                            </span>
                                                                        ))}
                                                                    </div>
                                                                </div>

                                                                {!isOffered && selectedBarberId && (
                                                                    <div className="border-t border-surface-container-highest/50 pt-1.5 mt-0.5 text-xs text-on-surface-variant/60 italic">
                                                                        Ten barber nie wykonuje tej usługi.
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        );
                                    })}

                                    {availableAddons.length > 0 && (
                                        <div className="space-y-3">
                                            <h3 className="text-xs uppercase tracking-wider text-on-surface-variant border-b border-surface-container-highest pb-2">
                                                Dodatki do wybranych usług
                                            </h3>
                                            <div className="flex flex-wrap gap-2">
                                                {availableAddons.map((addon) => {
                                                    const isSelected = selectedServices.some((s) => s.id === addon.id);
                                                    const isOffered = isServiceOfferedBy(addon, selectedBarberId);
                                                    const price = addon.discountedPrice ?? addon.price;
                                                    return (
                                                        <button
                                                            key={addon.id}
                                                            type="button"
                                                            disabled={!isOffered}
                                                            aria-pressed={isSelected}
                                                            onClick={() => toggleService(addon)}
                                                            className={`min-h-11 px-3 rounded-xl border text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 disabled:cursor-not-allowed ${isSelected
                                                                    ? "bg-primary/10 border-primary text-primary"
                                                                    : "bg-surface-container-high/40 border-surface-container-highest text-on-surface hover:border-primary/40"
                                                                }`}
                                                        >
                                                            {isSelected ? "✓ " : "+ "}
                                                            {addon.name} · {addon.duration} min · {price} zł
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {selectedTime && (
                            <div ref={summaryRef} tabIndex={-1} className="order-3 scroll-mt-24 focus:outline-none bg-on-primary/5 p-4 sm:p-6 min-w-0 rounded-2xl border border-primary/40 shadow-2xl transition-all animate-in fade-in slide-in-from-top-4 duration-300">
                                <h2 className="text-xs font-label uppercase text-primary tracking-widest block mb-2">Podsumowanie rezerwacji</h2>
                                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3 mb-4 border-b border-primary/20 pb-4">
                                    <div className="min-w-0">
                                        <h3 className="text-lg font-bold text-on-surface leading-snug break-words">{selectedServices.map((s) => s.name).join(" + ")}</h3>
                                        <p className="text-sm text-secondary mt-1 font-medium">
                                            Barber: <strong className="text-on-surface">{currentBarber?.name}</strong>
                                            {isAnyBarber && <span className="block text-xs text-on-surface-variant">Przydzielimy wolnego barbera – zobaczysz go w potwierdzeniu.</span>}
                                        </p>
                                        <p className="text-sm text-secondary font-medium">{selectedDate ? format(selectedDate, "dd MMMM yyyy", { locale: pl }) : ""}, godzina {selectedTime}</p>
                                        <p className="text-xs text-on-surface-variant/60 mt-0.5">Czas trwania: {totalDuration} min</p>
                                    </div>
                                    <div className="sm:text-right shrink-0 min-w-0">
                                        <span className="text-xs text-on-surface-variant/60 block uppercase">Razem</span>
                                        {vipCoversAll ? (
                                            <div className="flex flex-col sm:items-end">
                                                <span className="line-through text-xs text-on-surface-variant/60">{formatZl(estimatedPrice)}</span>
                                                <p className="text-2xl font-black text-success-fg">0,00 zł</p>
                                                <span className="text-xs text-primary uppercase font-bold tracking-wider">{vipActive ? "Klub VIP" : "Kod rabatowy"}</span>
                                            </div>
                                        ) : (
                                            <>
                                                <p className="text-2xl sm:text-3xl font-extrabold text-primary tabular-nums break-words" aria-live="polite">
                                                    {priceRange ? `${formatZl(priceRange.minPrice)}–${formatZl(priceRange.maxPrice)}` : formatZl(totalPrice)}
                                                </p>
                                                {vipActive && serverQuote && (
                                                    <span className="text-xs text-primary font-bold block">
                                                        Pakiet VIP pokrywa {vipCoveredName ? `„${vipCoveredName}”` : "usługę główną"} · reszta płatna według cennika
                                                    </span>
                                                )}
                                            </>
                                        )}
                                        {isQuoting && <span className="text-xs text-on-surface-variant">Przeliczam cenę…</span>}
                                    </div>
                                </div>

                                {(priceChanged || (serverQuote && serverQuote.promotionNames.length > 0) || priceRange) && (
                                    <div role="status" className="mb-5 p-3 rounded-xl border border-primary/30 bg-primary/10 text-xs text-on-surface space-y-1">
                                        {priceChanged && (
                                            <p className="font-bold">
                                                {totalPrice > estimatedPrice
                                                    ? `Promocja nie obejmuje wybranej godziny. Cena za ten termin: ${formatZl(totalPrice)} (w godzinach promocji ${formatZl(estimatedPrice)}).`
                                                    : `W wybranym terminie obowiązuje promocja: ${formatZl(totalPrice)} zamiast ${formatZl(estimatedPrice)}.`}
                                            </p>
                                        )}
                                        {serverQuote && serverQuote.promotionNames.length > 0 && <p>Uwzględnione promocje: {serverQuote.promotionNames.join(", ")}.</p>}
                                        {priceRange && <p>Cena zależy od przydzielonego barbera – dokładną kwotę zobaczysz w potwierdzeniu rezerwacji.</p>}
                                    </div>
                                )}

                                {!rescheduleId && (
                                    <div className="mb-5" data-testid="discount-code">
                                        {codeApplied && serverQuote ? (
                                            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-success-border bg-success-bg text-sm" role="status">
                                                <span className="flex items-center gap-2 text-on-surface min-w-0">
                                                    <TicketPercent className="w-4 h-4 text-success-fg shrink-0" aria-hidden />
                                                    <span className="min-w-0">
                                                        Kod <strong className="tracking-wider">{serverQuote.appliedCode}</strong> ({serverQuote.appliedCodeLabel}):{" "}
                                                        <strong className="text-success-fg tabular-nums">−{formatZl(serverQuote.codeSavings)}</strong>
                                                        {serverQuote.replacedPromotionNames.length > 0 && (
                                                            <span className="block text-xs text-on-surface-variant">
                                                                Promocje nie łączą się z kodem – kod zastąpił „{serverQuote.replacedPromotionNames.join("”, „")}”, bo jest korzystniejszy.
                                                            </span>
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
                                            <form
                                                onSubmit={(e) => {
                                                    e.preventDefault();
                                                    setSubmittedCode(codeInput.trim().toUpperCase().replace(/\s+/g, ""));
                                                }}
                                                className="flex flex-col gap-1.5"
                                            >
                                                <label htmlFor="discount-code-input" className="text-xs uppercase tracking-wider font-bold text-on-surface-variant">
                                                    Kod rabatowy
                                                </label>
                                                <div className="flex gap-2">
                                                    <input
                                                        id="discount-code-input"
                                                        value={codeInput}
                                                        onChange={(e) => setCodeInput(e.target.value)}
                                                        maxLength={40}
                                                        autoComplete="off"
                                                        autoCapitalize="characters"
                                                        spellCheck={false}
                                                        placeholder="np. FC-7KQ2-M9XP"
                                                        aria-invalid={Boolean(submittedCode && serverQuote?.codeError)}
                                                        aria-describedby="discount-code-hint"
                                                        className="flex-1 min-w-0 min-h-11 px-3 rounded-xl bg-surface-container-lowest border border-surface-container-highest text-sm text-on-surface uppercase tracking-wider outline-none focus-visible:ring-2 focus-visible:ring-primary focus:border-primary"
                                                    />
                                                    <button
                                                        type="submit"
                                                        disabled={!codeInput.trim() || isQuoting}
                                                        className="min-h-11 px-4 rounded-xl border border-primary/50 text-primary text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                                    >
                                                        {isQuoting && submittedCode ? "Sprawdzam…" : "Zastosuj"}
                                                    </button>
                                                </div>
                                                <p id="discount-code-hint" className={`text-xs ${submittedCode && serverQuote?.codeError ? "text-error" : "text-on-surface-variant"}`} aria-live="polite">
                                                    {submittedCode && serverQuote?.codeError ? serverQuote.codeError : "Kod nie łączy się z promocją na tę samą usługę – liczymy korzystniejszy rabat. Jeden kod na wizytę."}
                                                </p>
                                            </form>
                                        )}
                                    </div>
                                )}

                                {!rescheduleId && account && (
                                    <div className="mb-5 p-4 rounded-xl border border-surface-container-highest bg-surface-container-high/40 text-xs space-y-2">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="uppercase tracking-wider font-bold text-on-surface-variant">Twoje dane</span>
                                            <Link href="/profile/settings" className="min-h-11 inline-flex items-center px-3 rounded-xl font-bold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                                                Zmień w profilu
                                            </Link>
                                        </div>
                                        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm">
                                            <div><dt className="text-xs text-on-surface-variant">Imię i nazwisko</dt><dd className="font-semibold text-on-surface wrap-break-word">{account.fullName}</dd></div>
                                            <div><dt className="text-xs text-on-surface-variant">E-mail</dt><dd className="font-semibold text-on-surface break-all">{account.email ?? "–"}</dd></div>
                                            <div><dt className="text-xs text-on-surface-variant">Telefon</dt><dd className={`font-semibold ${account.phoneValid ? "text-on-surface" : "text-error"}`}>{account.phone ?? "Brak poprawnego numeru"}</dd></div>
                                        </dl>
                                        <p className="text-on-surface-variant">
                                            Potwierdzenie i przypomnienia wyślemy e-mailem i w aplikacji.{" "}
                                            <Link href="/profile/settings#notifications" className="text-primary font-semibold underline-offset-2 hover:underline">Zgody i powiadomienia</Link>
                                        </p>
                                        {needsPhone && (
                                            <p role="alert" className="text-error font-semibold">
                                                Uzupełnij numer telefonu (+48 i 9 cyfr) w profilu – bez niego salon nie przyjmie rezerwacji.
                                            </p>
                                        )}
                                    </div>
                                )}
                                {needsAccount && (
                                    <div role="alert" className="mb-5 p-4 rounded-xl border border-primary/40 bg-primary/10 text-sm text-on-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <span>Rezerwacja online wymaga konta – dzięki temu wyślemy potwierdzenie i przypomnienie.</span>
                                        <span className="flex gap-2 shrink-0">
                                            <Link href="/login?redirect=/reservations" className="min-h-11 inline-flex items-center px-4 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-bold text-xs transition-colors">Zaloguj się</Link>
                                            <Link href="/register" className="min-h-11 inline-flex items-center px-4 rounded-xl border border-primary/40 text-primary font-bold text-xs">Załóż konto</Link>
                                        </span>
                                    </div>
                                )}

                                {vipPlan && (vipPlan.remainingFreeVisits > 0 || vipPlan.remainingRefreshes > 0) && !rescheduleId && (
                                    <button
                                        type="button"
                                        role="switch"
                                        aria-checked={useVipFreeVisit && vipApplicable}
                                        disabled={!vipApplicable}
                                        onClick={() => setUseVipFreeVisit(!useVipFreeVisit)}
                                        className={`w-full p-4 rounded-xl border mb-5 transition-all cursor-pointer text-left flex items-center justify-between gap-3 disabled:cursor-not-allowed disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${useVipFreeVisit && vipApplicable
                                                ? "bg-primary/20 border-primary shadow-lg shadow-primary/10"
                                                : "bg-surface-container-high/40 border-surface-container-highest hover:border-primary/40"
                                            }`}
                                        data-testid="vip-toggle"
                                    >
                                        <span className="flex items-center gap-3 min-w-0">
                                            <span className={`p-2 rounded-lg text-lg ${useVipFreeVisit && vipApplicable ? "bg-primary text-on-primary" : "bg-surface-container text-primary"}`} aria-hidden>
                                                👑
                                            </span>
                                            <span className="min-w-0">
                                                <span className="text-xs font-bold text-on-surface uppercase tracking-wider flex flex-wrap items-center gap-2">
                                                    <span>Pakiet VIP: {vipPlan.planName}</span>
                                                    <span className="px-2 py-0.5 rounded-full text-xs bg-primary text-on-primary font-black normal-case tracking-normal">
                                                        {vipPoolLabel}
                                                    </span>
                                                </span>
                                                {vipNotes.map((note) => (
                                                    <span key={note} className="block text-xs text-on-surface-variant mt-0.5">
                                                        {note}
                                                    </span>
                                                ))}
                                            </span>
                                        </span>
                                        <span className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors ${useVipFreeVisit && vipApplicable ? "bg-primary" : "bg-surface-container-highest"}`} aria-hidden>
                                            <span className={`inline-block h-5 w-5 transform rounded-full bg-background shadow-md transition ${useVipFreeVisit && vipApplicable ? "translate-x-5" : "translate-x-0"}`} />
                                        </span>
                                    </button>
                                )}

                                {!rescheduleId && (
                                    <div className="mb-6">
                                        {vipCoversAll ? (
                                            <div className="p-4 rounded-xl border border-success-border bg-success-bg text-on-surface flex items-center gap-3">
                                                <span className="text-xl">👑</span>
                                                <div>
                                                    <div className="text-xs font-bold text-success-fg uppercase tracking-wide">
                                                        {vipActive ? "W ramach pakietu VIP – bez płatności" : "Kod rabatowy pokrywa całą wizytę"}
                                                    </div>
                                                    <div className="text-xs text-on-surface-variant/90 mt-0.5">
                                                        {vipActive
                                                            ? "Wizyta rozliczona z Twojego pakietu. Nie płacisz przy rezerwacji ani w salonie."
                                                            : "Do zapłaty 0 zł – nie płacisz przy rezerwacji ani w salonie."}
                                                    </div>
                                                </div>
                                            </div>
                                        ) : (
                                            <>
                                                <label className="text-xs uppercase tracking-wider text-on-surface-variant/80 block mb-2 font-medium">
                                                    {vipActive && serverQuote ? `Do zapłaty poza pakietem: ${formatZl(serverQuote.totalPrice)} – forma płatności` : "Wybierz formę płatności"}
                                                </label>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                    {bookingConfig.allowOnlinePayment && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setPaymentMethod("ONLINE")}
                                                            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${paymentMethod === "ONLINE" ? "bg-primary/10 border-primary text-on-surface shadow-md shadow-primary/10" : "bg-surface-container-high/40 border-surface-container-highest text-on-surface-variant hover:border-primary/40"}`}
                                                        >
                                                            <div className={`text-sm font-bold ${paymentMethod === "ONLINE" ? "text-primary" : ""}`}>Płatność online</div>
                                                            <div className="text-xs opacity-70 mt-0.5">BLIK, Przelewy24 lub karta</div>
                                                        </button>
                                                    )}

                                                    {bookingConfig.allowOnSitePayment ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => setPaymentMethod("ON_SITE")}
                                                            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${paymentMethod === "ON_SITE" ? "bg-primary/10 border-primary text-on-surface shadow-md shadow-primary/10" : "bg-surface-container-high/40 border-surface-container-highest text-on-surface-variant hover:border-primary/40"}`}
                                                        >
                                                            <div className={`text-sm font-bold ${paymentMethod === "ON_SITE" ? "text-primary" : ""}`}>W salonie</div>
                                                            <div className="text-xs opacity-70 mt-0.5">Gotówka / Karta na miejscu</div>
                                                        </button>
                                                    ) : bookingConfig.hasNoShowStrikes ? (
                                                        <div className="p-3.5 rounded-xl border border-warning-border bg-warning-bg text-on-surface flex flex-col justify-center">
                                                            <div className="text-xs font-bold text-warning-fg flex items-center gap-1.5">
                                                                <span>⚠️</span> Płatność w salonie zablokowana
                                                            </div>
                                                            <div className="text-xs text-on-surface-variant/90 mt-1 leading-snug">
                                                                Ze względu na wcześniejszą nieobecność bez odwołania prosimy o płatność online przy rezerwacji.
                                                            </div>
                                                        </div>
                                                    ) : null}
                                                </div>
                                                {!bookingConfig.allowOnlinePayment && !bookingConfig.allowOnSitePayment && (
                                                    <p className="text-xs text-error mt-2">
                                                        Rezerwacje online są obecnie wstrzymane w ustawieniach salonu.
                                                    </p>
                                                )}
                                            </>
                                        )}
                                    </div>
                                )}

                                {bookingConfig.policy && (
                                    <p className="text-xs text-on-surface-variant mb-3">
                                        Bezpłatne odwołanie do {bookingConfig.policy.minCancelHours} h przed wizytą. Płatność online zawsze zwracamy w całości; późniejsze odwołanie jest raz wybaczane, kolejne dolicza ostrzeżenie.
                                        {bookingConfig.policy.lateCancelFeeAmount > 0 && ` Późne odwołanie: ${bookingConfig.policy.lateCancelFeeAmount.toFixed(2).replace(".", ",")} zł.`}
                                        {bookingConfig.policy.noShowFeeAmount > 0 && ` Nieobecność bez odwołania: ${bookingConfig.policy.noShowFeeAmount.toFixed(2).replace(".", ",")} zł.`}
                                    </p>
                                )}

                                <button
                                    className="w-full bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary py-4 rounded-xl font-bold text-base transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-xl shadow-primary/20 cursor-pointer"
                                    disabled={locked || bookingConfig.isBlocked}
                                    onClick={handleBooking}
                                >
                                    {bookingConfig.isBlocked
                                        ? "Konto zablokowane"
                                        : redirecting
                                            ? "Przechodzę do płatności…"
                                            : isPending
                                            ? "Rezerwuję…"
                                            : rescheduleId
                                                ? "Zatwierdź nowy termin"
                                                : vipCoversAll
                                                    ? vipActive
                                                        ? "Zarezerwuj w ramach pakietu VIP"
                                                        : "Zarezerwuj – kod pokrywa całość"
                                                    : needsAccount
                                                        ? "Zaloguj się, aby zarezerwować"
                                                        : needsPhone
                                                            ? "Uzupełnij numer telefonu"
                                                            : paymentMethod === "ONLINE"
                                                                ? "Przejdź do płatności (BLIK, Przelewy24, karta)"
                                                                : "Zarezerwuj"}
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                <BookingSummaryRail
                    services={selectedServices.map((s) => ({ id: s.id, name: s.name }))}
                    barberName={selectedBarberId ? (currentBarber?.name ?? null) : null}
                    isAnyBarber={isAnyBarber}
                    dateLabel={selectedDate ? format(selectedDate, "EEEE, d MMMM", { locale: pl }) : null}
                    time={selectedTime}
                    durationMin={totalDuration}
                    priceLabel={
                        selectedServices.length === 0
                            ? null
                            : vipCoversAll
                                ? "0 zł"
                                : priceRange
                                    ? `od ${formatZl(priceRange.minPrice)}`
                                    : formatZl(!serverQuote && vipRequested && vipEstimatedPrice !== null ? vipEstimatedPrice : totalPrice)
                    }
                    vipNote={
                        vipRequested && vipCoverage?.ok && !(serverQuote && !serverQuote.vipFreeVisit)
                            ? `Pakiet VIP: „${vipCoveredName ?? vipCoverage.line.name}” w cenie pakietu`
                            : null
                    }
                    policy={bookingConfig.policy ? `Bezpłatne odwołanie do ${bookingConfig.policy.minCancelHours} h przed wizytą. Płatność online zawsze zwracamy w całości.` : null}
                    onMissingStep={guideToMissingStep}
                    onContinue={() => {
                        summaryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                        summaryRef.current?.focus({ preventScroll: true });
                    }}
                    onPickTime={() => calendarSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                />
            </div>

            {selectedTime && selectedServices.length > 0 && (
                <div className="fixed bottom-0 left-0 right-0 z-40 bg-surface-container-highest/95 backdrop-blur-md border-t border-primary/30 px-3.5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-4 sm:pt-4 shadow-2xl lg:hidden flex items-center justify-between gap-4 animate-in slide-in-from-bottom duration-300">
                    <div className="min-w-0">
                        <p className="text-xs uppercase font-bold text-primary tracking-wider">
                            {selectedTime} • {currentBarber?.name}
                        </p>
                        <p className="text-xs text-on-surface truncate font-semibold">
                            {selectedServices.map((s) => s.name).join(", ")}
                        </p>
                        <p className="text-sm font-bold text-primary">
                            {vipCoversAll ? "0 zł" : priceRange ? `od ${formatZl(priceRange.minPrice)}` : formatZl(!serverQuote && vipRequested && vipEstimatedPrice !== null ? vipEstimatedPrice : totalPrice)}{" "}
                            <span className="text-xs text-on-surface-variant font-normal">({totalDuration} min)</span>
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => summaryRef.current?.scrollIntoView({ behavior: "smooth" })}
                        className="inline-flex min-h-11 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-bold text-xs uppercase tracking-wider shrink-0 cursor-pointer shadow-md transition-colors items-center justify-center"
                    >
                        Podsumowanie
                    </button>
                </div>
            )}

            {isWaitlistModalOpen && (
                <div className="fixed inset-0 bg-modal-backdrop backdrop-blur-md z-50 flex p-3 sm:p-4 overflow-y-auto overscroll-contain">
                    <div className="m-auto bg-surface-container border border-surface-container-high rounded-2xl max-w-md w-full shadow-2xl animate-in zoom-in-95 duration-150 p-5 sm:p-6">
                        <div className="flex items-center justify-between pb-4 border-b border-surface-container-high/60">
                            <div className="flex items-center gap-2.5">
                                <span className="text-xl">🔔</span>
                                <div>
                                    <h2 className="font-bold text-sm text-on-surface uppercase tracking-wide">
                                        Kolejka na zwolniony termin
                                    </h2>
                                    <p className="text-xs text-on-surface-variant">
                                        Gdy zwolni się pasujący termin, dostaniesz e-mail i powiadomienie. Rezerwuje ten, kto pierwszy potwierdzi.
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsWaitlistModalOpen(false)}
                                className="p-1.5 rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="py-4 space-y-4">
                            <div className="p-3.5 rounded-xl bg-surface-container-high/50 border border-surface-container-highest text-xs space-y-1">
                                <div>Data: <strong className="text-on-surface">{selectedDate ? format(selectedDate, "dd MMMM yyyy", { locale: pl }) : "Wybierz datę"}</strong></div>
                                <div>Barber: <strong className="text-on-surface">{!selectedBarberId || isAnyBarber ? "Dowolny barber" : currentBarber?.name}</strong></div>
                                <div>Usługi: <strong className="text-on-surface">{selectedServices.length > 0 ? selectedServices.map(s => s.name).join(", ") : "Wybierz przynajmniej jedną usługę"}</strong></div>
                            </div>

                            <div>
                                <label className="text-xs font-bold text-on-surface block mb-1.5 uppercase tracking-wider">
                                    Preferowana pora dnia
                                </label>
                                <div className="grid grid-cols-3 gap-2">
                                    {[
                                        { key: "ALL_DAY", label: "Cały dzień" },
                                        { key: "MORNING", label: "Rano (8-12)" },
                                        { key: "AFTERNOON", label: "Południe (12-16)" },
                                    ].map((p) => (
                                        <button
                                            key={p.key}
                                            type="button"
                                            onClick={() => setWaitlistPreferredRange(p.key as "ALL_DAY" | "MORNING" | "AFTERNOON")}
                                            className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${waitlistPreferredRange === p.key
                                                    ? "bg-primary text-on-primary border-primary shadow-sm"
                                                    : "bg-surface-container-lowest border-surface-container-high text-on-surface-variant hover:text-on-surface"
                                                }`}
                                        >
                                            {p.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="text-xs text-on-surface-variant/90 bg-primary/10 border border-primary/25 p-3 rounded-xl leading-relaxed">
                                Gdy ktoś odwoła wizytę w wybranym dniu, wyślemy e-mail i powiadomienie do wszystkich osób z kolejki naraz. Rezerwuje ten, kto pierwszy potwierdzi termin – nie trzymamy go dla nikogo.
                            </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-container-high/60">
                            <button
                                type="button"
                                onClick={() => setIsWaitlistModalOpen(false)}
                                className="px-4 py-2 text-xs text-on-surface-variant hover:text-on-surface cursor-pointer"
                            >
                                Anuluj
                            </button>
                            <button
                                type="button"
                                disabled={isJoiningWaitlist || !selectedDate || selectedServices.length === 0}
                                onClick={async () => {
                                    setIsJoiningWaitlist(true);
                                    const res = await addToWaitlistAction({
                                        barberId: selectedBarberId || "any",
                                        targetDate: format(selectedDate!, "yyyy-MM-dd"),
                                        preferredTimeRange: waitlistPreferredRange,
                                        serviceIds: selectedServices.map((s) => s.id),
                                    });
                                    setIsJoiningWaitlist(false);
                                    if (res.success) {
                                        notify.success("Zapisano do kolejki. Damy znać e-mailem i w aplikacji, gdy zwolni się pasujący termin.");
                                        setIsWaitlistModalOpen(false);
                                    } else {
                                        notify.error(res.message || "Błąd podczas dodawania do kolejki.");
                                    }
                                }}
                                className="inline-flex px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-black uppercase tracking-wider shadow-lg shadow-primary/20 cursor-pointer disabled:opacity-50 transition-all min-h-11 items-center justify-center"
                            >
                                {isJoiningWaitlist ? "Zapisywanie..." : "Zapisz do kolejki"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

/**
 * Kreator rezerwacji w granicy Suspense (parametry adresu czytane po stronie klienta).
 * @param initialBarbers - Aktywni barberzy pobrani na serwerze razem ze stroną.
 * @returns Strona rezerwacji.
 */
export default function BookingClient({ initialBarbers }: { initialBarbers: BarberItem[] }) {
    return (
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-primary">Ładowanie...</div>}>
            <BookingContent initialBarbers={initialBarbers} />
        </Suspense>
    );
}
