import { getProfileData } from "./actions";
import FavoriteBarberCard from "./_components/FavoriteBarberCard";
import ServiceCollageThumbnail from "./_components/ServiceCollageThumbnail";
import WaitlistBanner from "./_components/WaitlistBanner";
import { AccountStatusBadge } from "./_components/AccountStatusBadge";
import { getUserWaitlistEntries } from "@/lib/waitlist";
import { getSubscriptionBenefitBalance } from "@/lib/membership/subscription-benefits";
import { redirect } from "next/navigation";
import { createGoogleCalendarUrl, createIcsDataUrl } from "@/lib/calendar";
import CancelButton from "./_components/CancelButton";
import Link from "next/link";
import { formatDate, formatTime } from "@/lib/format";
import { Avatar } from "@/lib/ui/Avatar";
import { VipBadge } from "@/lib/ui/VipBadge";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";
import {
    Calendar,
    ExternalLink,
    ChevronRight,
    Clock,
    Star,
    Headphones,
    ArrowUpRight,
    CreditCard,
    Banknote,
    CheckCircle2,
    XCircle,
    RotateCcw,
    Download,
} from "lucide-react";
import { BTN_RATE, BTN_ROW_SECONDARY, CHIP_DONE } from "@/lib/ui/buttons";

export const metadata = { title: "Moje konto" };

/**
 * Funkcja getRelativeTimeLabel przyjmuje datę docelową i aktualną datę, a następnie zwraca etykietę tekstową opisującą, jak daleko w przyszłości znajduje się data docelowa w stosunku do dzisiejszej daty. Obsługuje różne przypadki, takie jak "Dziś", "Jutro", "Pojutrze", "Za X dni" oraz "Za tydzień" lub "Za X tygodni".
 * @param targetDate - Data docelowa, dla której ma zostać obliczona etykieta czasu względnego.
 * @param now - Aktualna data, używana do porównania z datą docelową.
 * @returns Zwraca ciąg znaków reprezentujący etykietę czasu względnego dla daty docelowej.
 * @throws Błąd, jeśli data docelowa lub aktualna data nie są prawidłowymi obiektami Date.
 */
function getRelativeTimeLabel(targetDate: Date, now: Date): string {
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfTarget = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
    const diffDays = Math.round((startOfTarget.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays === 0) return "Dziś";
    if (diffDays === 1) return "Jutro";
    if (diffDays === 2) return "Pojutrze";
    if (diffDays > 2 && diffDays < 7) return `Za ${diffDays} dni`;
    if (diffDays >= 7 && diffDays < 14) return "Za tydzień";
    if (diffDays >= 14) return `Za ${Math.round(diffDays / 7)} tyg.`;
    return "Wkrótce";
}

/**
 * Funkcja ProfilePage renderuje stronę profilu użytkownika, wyświetlając informacje o użytkowniku, nadchodzące wizyty, historię wizyt, preferowanego barbera oraz status subskrypcji. Pobiera dane użytkownika z bazy danych i odpowiednio je prezentuje. 
 * @returns Zwraca element JSX reprezentujący stronę profilu użytkownika.
 * @throws Jeśli użytkownik nie jest zalogowany, następuje przekierowanie do strony logowania.
 */
export default async function ProfilePage() {
    const [data, salon] = await Promise.all([getProfileData(), getPublicSalonProfile().catch(() => null)]);

    if (!data || !data.user) {
        redirect("/login?redirect=/profile");
    }

    const { user, reservations, barbers, activeSubscription } = data;
    const now = new Date();

    const upcoming = reservations
        .filter((r) => new Date(r.startTime) >= now && r.status !== "CANCELLED")
        .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())[0];

    const pastReservations = reservations
        .filter((r) => r.id !== upcoming?.id)
        .slice(0, 3);

    const isVipMember = Boolean(activeSubscription);
    const vipBenefitBalance = isVipMember ? await getSubscriptionBenefitBalance(user.id) : null;
    const favoriteBarber = user.favoriteBarber;

    const userWaitlist = await getUserWaitlistEntries(user.id);
    const waitlistOffers = userWaitlist.filter((w) => w.status === "OFFERED");
    const waitingEntries = userWaitlist.filter((w) => w.status === "WAITING");

    const upcomingDuration = upcoming?.services.reduce(
        (acc: number, s: { duration?: number }) => acc + (s.duration || 30),
        0
    ) || 45;

    const googleCalUrl = upcoming
        ? createGoogleCalendarUrl({
            title: `Wizyta: Fresh Cut (${upcoming.barber.name})`,
            description: `Usługi: ${upcoming.services.map((s: { service: { name: string } }) => s.service.name).join(", ")}`,
            location: "Fresh Cut Barbershop",
            startTime: new Date(upcoming.startTime),
            durationMinutes: upcomingDuration,
        })
        : "";

    const appleCalUrl = upcoming
        ? createIcsDataUrl({
            title: `Wizyta: Fresh Cut (${upcoming.barber.name})`,
            description: `Usługi: ${upcoming.services.map((s: { service: { name: string } }) => s.service.name).join(", ")}`,
            location: "Fresh Cut Barbershop",
            startTime: new Date(upcoming.startTime),
            durationMinutes: upcomingDuration,
        })
        : "";

    const memberSinceDate = formatDate(user.createdAt, "d MMMM yyyy");

    const isUpcomingPaidOnline = (upcoming as unknown as { paymentMethod?: string })?.paymentMethod === "ONLINE";
    const relativeTimeLabel = upcoming ? getRelativeTimeLabel(new Date(upcoming.startTime), now) : null;

    return (
        <div className="space-y-8 w-full">
            <section className="pb-6 border-b border-surface-container-high/80">
                <div className="flex items-center gap-5">
                    <div className="relative">
                        <Avatar seed={user.id}
                            src={user.avatarUrl}
                            name={user.fullName}
                            size="2xl"
                            shape="rounded"
                            className="shadow-lg shadow-black/40"
                        />
                        {isVipMember && (
                            <div className="absolute -bottom-1.5 -right-1.5 bg-primary text-on-primary text-xs font-black px-2 py-0.5 rounded-md uppercase tracking-wider shadow-md z-10">
                                VIP
                            </div>
                        )}
                    </div>

                    <div>
                        <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-on-surface">
                            {user.fullName || "Twoje konto"}
                        </h1>
                        <div className="flex flex-wrap items-center gap-2.5 text-xs text-on-surface-variant mt-1">
                            <span className="font-medium text-on-surface/80">{user.email}</span>
                            <span>•</span>
                            <span>Konto od <strong className="text-on-surface font-semibold">{memberSinceDate}</strong></span>
                        </div>
                        <div className="mt-2">
                            <AccountStatusBadge evaluation={data.noShowEvaluation} />
                        </div>
                    </div>
                </div>
            </section>

            <WaitlistBanner initialOffers={waitlistOffers} waitingEntries={waitingEntries} />

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-6 items-stretch">
                <div className="md:col-span-2 xl:col-span-6 bg-surface-container border border-surface-container-high rounded-2xl p-6 flex flex-col justify-between shadow-xl relative overflow-hidden">
                    <div className="space-y-4">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-primary" />
                                <span className="text-xs uppercase font-bold tracking-label text-primary">
                                    Najbliższa wizyta
                                </span>
                            </div>
                            {upcoming && relativeTimeLabel && (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-primary bg-primary/10 border border-primary/25 px-3 py-1 rounded-lg">
                                    <Clock className="w-3.5 h-3.5 text-primary" />
                                    <span>{relativeTimeLabel}</span>
                                </span>
                            )}
                        </div>

                        {upcoming ? (
                            <div className="space-y-4">
                                <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-center">
                                    <ServiceCollageThumbnail
                                        services={upcoming.services}
                                        className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl border border-primary/20 bg-surface-container-high"
                                    />

                                    <div className="space-y-2 min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            {upcoming.subscriptionUsage && <VipBadge benefitType={upcoming.subscriptionUsage.benefitType} />}
                                            {upcoming.subscriptionUsage && Number(upcoming.totalPrice) === 0 ? null : isUpcomingPaidOnline ? (
                                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium tracking-wide bg-surface-container-high text-on-surface border border-outline-variant/30">
                                                    <CreditCard className="w-3.5 h-3.5 text-success-fg" />
                                                    <span>Opłacono online</span>
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium tracking-wide bg-surface-container-high text-on-surface-variant border border-outline-variant/30">
                                                    <Banknote className="w-3.5 h-3.5 text-primary" />
                                                    <span>Płatność w salonie</span>
                                                </span>
                                            )}
                                        </div>

                                        <h2 className="font-headline font-black text-lg sm:text-xl text-on-surface tracking-tight leading-snug line-clamp-2">
                                            {upcoming.services.map((s: { service: { name: string } }) => s.service.name).join(" + ")}
                                        </h2>

                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-on-surface-variant pt-0.5">
                                            <div className="flex items-center gap-1.5">
                                                <Avatar seed={upcoming.barber.id} src={upcoming.barber.imageUrl} name={upcoming.barber.name} size="xs" />
                                                <span className="font-semibold text-on-surface">{upcoming.barber.name}</span>
                                            </div>
                                            <span>•</span>
                                            <span className="flex items-center gap-1">
                                                <Clock className="w-3.5 h-3.5 text-primary" /> {upcomingDuration} min
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                <div className="p-4 rounded-xl bg-surface-container/60 border border-surface-container-high/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div>
                                        <span className="text-xs uppercase font-bold tracking-wider text-on-surface-variant/70 block">Termin</span>
                                        <p className="text-sm sm:text-base font-headline font-bold text-primary flex flex-wrap items-center gap-2 mt-0.5">
                                            <span className="capitalize">
                                                {formatDate(upcoming.startTime, "EEEE, d MMMM")}
                                            </span>
                                            <span className="text-on-surface-variant/50 font-normal">•</span>
                                            <span>
                                                {formatTime(upcoming.startTime)}
                                            </span>
                                        </p>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2 self-start sm:self-center shrink-0">
                                        {googleCalUrl && (
                                            <a
                                                href={googleCalUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-xs font-semibold text-on-surface hover:text-primary transition-all"
                                            >
                                                <Calendar className="w-3.5 h-3.5 text-primary" />
                                                <span>Google</span>
                                                <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                                            </a>
                                        )}
                                        {appleCalUrl && (
                                            <a
                                                href={appleCalUrl}
                                                download={`wizyta-${upcoming.id.slice(0, 6)}.ics`}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-xs font-semibold text-on-surface hover:text-primary transition-all"
                                            >
                                                <Download className="w-3.5 h-3.5 text-primary" />
                                                <span>Apple (.ics)</span>
                                            </a>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="py-8 text-center space-y-2">
                                <p className="text-sm font-bold text-on-surface">Brak zaplanowanych wizyt</p>
                                <p className="text-xs text-on-surface-variant">Nie masz obecnie żadnych oczekujących rezerwacji.</p>
                            </div>
                        )}
                    </div>

                    <div className="pt-4 mt-4 border-t border-surface-container-high/60 flex flex-wrap items-center justify-between gap-3">
                        {upcoming ? (
                            <>
                                <div className="flex items-center gap-2">
                                    <Link
                                        href={`/reservations?reschedule=${upcoming.id}&barberId=${upcoming.barber.id}&serviceIds=${upcoming.services.map((s) => s.service.id).join(",")}`}
                                        className={BTN_ROW_SECONDARY}
                                    >
                                        Zmień termin
                                    </Link>
                                    <CancelButton reservationId={upcoming.id} />
                                </div>
                                <Link
                                    href="/profile/appointments"
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary/80 transition-colors ml-auto"
                                >
                                    <span>Wszystkie wizyty</span>
                                    <ChevronRight className="w-3.5 h-3.5" />
                                </Link>
                            </>
                        ) : (
                            <Link
                                href="/reservations"
                                className="inline-flex w-full py-2.5 bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary rounded-xl text-xs font-bold uppercase tracking-wider text-center transition-colors min-h-11 items-center justify-center"
                            >
                                Zarezerwuj wizytę
                            </Link>
                        )}
                    </div>
                </div>

                <FavoriteBarberCard favoriteBarber={favoriteBarber} barbers={barbers} />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-6 items-stretch">
                <section className="md:col-span-2 xl:col-span-6 bg-surface-container border border-surface-container-high rounded-2xl p-6 sm:p-7 flex flex-col justify-between shadow-xl">
                    <div className="space-y-5">
                        <div className="flex items-center justify-between">
                            <div>
                                <h2 className="font-headline font-bold text-base sm:text-lg text-on-surface">
                                    Ostatnie wizyty
                                </h2>
                                <p className="text-xs text-on-surface-variant">Podgląd zrealizowanych rezerwacji i możliwość dodania opinii</p>
                            </div>
                            <Link
                                href="/profile/appointments"
                                className="text-xs font-bold uppercase tracking-wider text-primary hover:underline flex items-center gap-1"
                            >
                                Pełna historia <ChevronRight className="w-3.5 h-3.5" />
                            </Link>
                        </div>

                        {pastReservations.length === 0 ? (
                            <p className="text-xs text-on-surface-variant py-8 text-center">Nie masz jeszcze zakończonych wizyt.</p>
                        ) : (
                            <div className="space-y-3">
                                {pastReservations.map((res) => {
                                    const isCancelled = res.status === "CANCELLED";
                                    const resDuration = res.services.reduce(
                                        (acc, s) => acc + (s.duration || 30),
                                        0
                                    ) || 45;
                                    const daysSinceVisit = Math.floor(
                                        (now.getTime() - new Date(res.startTime).getTime()) /
                                        (1000 * 60 * 60 * 24)
                                    );
                                    const hasReview = Boolean((res as unknown as { review?: { id: string } | null }).review);
                                    const canReview = res.status === "COMPLETED" && !hasReview && daysSinceVisit <= 30;

                                    return (
                                        <div
                                            key={res.id}
                                            className={`p-3.5 rounded-xl bg-surface-container/50 border border-surface-container-high/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 ${isCancelled ? "grayscale" : ""}`}
                                        >
                                            <div className="flex items-center gap-3.5 min-w-0">
                                                <ServiceCollageThumbnail services={res.services} />

                                                <div className="min-w-0">
                                                    <p className="text-xs sm:text-sm font-bold text-on-surface truncate">
                                                        {res.services.map((s) => s.service.name).join(" + ")}
                                                    </p>
                                                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-on-surface-variant mt-1">
                                                        <span>
                                                            {formatDate(res.startTime, "d MMM yyyy")}
                                                        </span>
                                                        <span className="text-on-surface-variant/50">•</span>
                                                        <div className="flex items-center gap-1.5">
                                                            <Avatar seed={res.barber.id} src={res.barber.imageUrl} name={res.barber.name} size="xs" />
                                                            <span className="font-semibold text-on-surface">
                                                                {res.barber.name}
                                                            </span>
                                                        </div>
                                                        <span className="text-on-surface-variant/50">•</span>
                                                        <span className="flex items-center gap-1">
                                                            <Clock className="w-3.5 h-3.5 text-primary" /> {resDuration} min
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end sm:shrink-0">
                                                <Link
                                                    href={`/reservations?barberId=${res.barber.id}&serviceIds=${res.services.map((s) => s.service.id).join(",")}`}
                                                    className={BTN_ROW_SECONDARY}
                                                >
                                                    <RotateCcw className="w-3.5 h-3.5 text-primary" aria-hidden />
                                                    <span className="sm:hidden">Ponów</span>
                                                    <span className="hidden sm:inline">Zarezerwuj ponownie</span>
                                                </Link>
                                                {!isCancelled && (
                                                    hasReview ? (
                                                        <span className={CHIP_DONE}>
                                                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden />
                                                            <span>Oceniono</span>
                                                        </span>
                                                    ) : canReview ? (
                                                        <Link
                                                            href={`/profile/appointments?reviewId=${res.id}`}
                                                            className={BTN_RATE}
                                                        >
                                                            <Star className="w-3.5 h-3.5 fill-primary" aria-hidden />
                                                            <span>Oceń</span>
                                                        </Link>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            disabled
                                                            title="Minęło 30 dni od wizyty"
                                                            className={BTN_RATE}
                                                        >
                                                            <Star className="w-3.5 h-3.5" aria-hidden />
                                                            <span>Oceń</span>
                                                        </button>
                                                    )
                                                )}
                                                {isCancelled ? (
                                                    <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-lg bg-surface-container-high/70 text-on-surface-variant/80 border border-outline-variant/25">
                                                        <XCircle className="w-3.5 h-3.5 text-danger-fg shrink-0" />
                                                        <span>Anulowano</span>
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-lg bg-surface-container-high/70 text-on-surface-variant border border-outline-variant/25">
                                                        <CheckCircle2 className="w-3.5 h-3.5 text-success-fg shrink-0" />
                                                        <span>Zrealizowano</span>
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </section>

                <section className="xl:col-span-3 bg-surface-container border border-surface-container-high rounded-2xl p-6 flex flex-col justify-between shadow-xl relative overflow-hidden">
                    <div className="space-y-4">
                        <div className="flex items-center justify-between">
                            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                                <CreditCard className="w-5 h-5" />
                            </div>
                            {isVipMember ? (
                                <span className="bg-primary/20 text-primary border border-primary/40 text-xs font-black px-2 py-0.5 rounded uppercase tracking-wider">
                                    VIP
                                </span>
                            ) : (
                                <span className="bg-surface-container-high text-on-surface-variant/80 border border-outline-variant/30 text-xs font-bold px-2 py-0.5 rounded uppercase tracking-wider">
                                    Standard
                                </span>
                            )}
                        </div>

                        <div>
                            <span className="text-xs font-bold uppercase tracking-label text-primary block mb-1">
                                Status Członkowski
                            </span>
                            <h2 className="font-headline font-black text-base text-on-surface">
                                {isVipMember ? `Klub VIP – Plan ${activeSubscription?.plan.name}` : "Karnety Członkowskie VIP"}
                            </h2>
                            {isVipMember && activeSubscription ? (
                                <div className="mt-2 space-y-2">
                                    <p className="text-xs text-on-surface-variant">
                                        Ważny do: <strong className="text-on-surface">{formatDate(activeSubscription.expiresAt, "dd.MM.yyyy")}</strong>
                                    </p>
                                    {activeSubscription.status === "PAUSED" && (
                                        <p className="p-2.5 rounded-xl bg-surface-container-high/60 border border-warning-border text-xs text-on-surface">
                                            Odnawianie wstrzymane. Wizyty z pakietu działają do {formatDate(activeSubscription.expiresAt, "dd.MM.yyyy")}, potem karnet się nie odnowi.
                                        </p>
                                    )}
                                    {vipBenefitBalance && (
                                        <div className="p-2.5 rounded-xl bg-surface-container-high/60 border border-primary/20 space-y-1.5 text-xs">
                                            <div className="flex justify-between items-center text-xs">
                                                <span className="text-on-surface-variant">Darmowe strzyżenia:</span>
                                                <span className="font-bold text-primary">
                                                    {vipBenefitBalance.fullServicesRemaining} / {vipBenefitBalance.fullServicesTotal}
                                                </span>
                                            </div>
                                            {vipBenefitBalance.refreshServicesTotal > 0 && (
                                                <div className="flex justify-between items-center text-xs">
                                                    <span className="text-on-surface-variant">Szybkie odświeżenia:</span>
                                                    <span className="font-bold text-on-surface">
                                                        {vipBenefitBalance.refreshServicesRemaining} / {vipBenefitBalance.refreshServicesTotal}
                                                    </span>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    <ul className="space-y-1 text-xs text-on-surface-variant">
                                        {activeSubscription.plan.features.map((feat, idx) => (
                                            <li key={idx} className="flex items-start gap-1.5 leading-tight">
                                                <span className="text-primary font-bold text-xs shrink-0">✓</span>
                                                <span>{feat}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            ) : (
                                <p className="text-xs text-on-surface-variant mt-1.5 leading-relaxed">
                                    Wybierz plan (Fresh, Sharp lub Prime) i płać raz w miesiącu. Comiesięczne cięcia, szybkie odświeżenie, zniżka na kosmetyki w salonie oraz napoje w cenie.
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-surface-container-high/60">
                        <Link
                            href={isVipMember ? "/profile/billing" : "/membership"}
                            className="flex items-center justify-center gap-1.5 w-full py-2.5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-bold text-xs uppercase tracking-wider transition-all text-center shadow-md shadow-primary/10 min-h-11"
                        >
                            <span>{isVipMember ? "Zarządzaj" : "Dołącz do VIP"}</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                    </div>
                </section>

                <section className="xl:col-span-3 bg-surface-container border border-surface-container-high rounded-2xl p-6 flex flex-col justify-between shadow-xl">
                    <div className="space-y-4">
                        <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                            <Headphones className="w-5 h-5" />
                        </div>
                        <div>
                            <h2 className="font-headline font-bold text-base text-on-surface">Potrzebujesz pomocy?</h2>
                            <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                                Zmiana terminu, życzenia przed wizytą albo inne pytania.
                            </p>
                        </div>
                    </div>

                    <div className="mt-6 flex flex-col gap-2">
                        <Link
                            href="/contact#formularz"
                            className="min-h-11 flex items-center justify-center gap-2 w-full rounded-xl bg-surface-container-high hover:bg-surface-bright border border-outline-variant/10 text-xs font-bold uppercase tracking-wider text-on-surface hover:text-primary transition-all text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <span>Napisz do salonu</span>
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden />
                        </Link>
                        {salon?.phone && (
                            <a
                                href={`tel:${salon.phone.replace(/\s+/g, "")}`}
                                className="min-h-11 flex items-center justify-center gap-2 w-full rounded-xl text-xs font-bold text-on-surface-variant hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                <span>Zadzwoń: {salon.phone}</span>
                            </a>
                        )}
                    </div>
                </section>
            </div>
        </div>
    );
}
