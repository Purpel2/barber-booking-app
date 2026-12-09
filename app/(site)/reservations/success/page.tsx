import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { confirmOnlinePayment } from "@/lib/finance/online-payment";
import { CalendarClock, CalendarPlus, CheckCircle2, Clock3, Download, Home, ListChecks, XCircle } from "lucide-react";
import { Avatar } from "@/lib/ui/Avatar";
import { PaymentBadge } from "@/lib/ui/PaymentBadge";
import { formatPLN } from "@/lib/format";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";
import { googleCalendarUrl } from "@/lib/calendar/ics";
import { reservationToEvent } from "@/lib/calendar/reservation-event";

interface PageProps {
    searchParams: Promise<{ id?: string; session_id?: string }>;
}

/**
 * Potwierdzenie rezerwacji:
 * 1. Klient widzi wyłącznie własną rezerwację (administrator każdą).
 * 2. Sesja Stripe jest przyjmowana tylko, gdy metadata.reservationId odpowiada tej rezerwacji.
 * 3. Płatność jest potwierdzana w transakcji razem z zapisem Transaction.
 */
export default async function ReservationSuccessPage(props: PageProps) {
    const searchParams = await props.searchParams;
    const id = searchParams?.id;
    const sessionId = searchParams?.session_id;

    if (!id) {
        return (
            <div className="bg-background text-on-surface flex items-center justify-center px-4 py-16">
                <div className="text-center">
                    <h1 className="text-2xl font-bold mb-2">Nie znaleziono tej rezerwacji.</h1>
                    <Link href="/reservations" className="text-primary underline text-sm">
                        Wróć do wyboru terminu
                    </Link>
                </div>
            </div>
        );
    }

    const supabase = await createClient();
    const {
        data: { user: authUser },
    } = await supabase.auth.getUser();

    if (!authUser) {
        return (
            <div className="bg-background text-on-surface flex items-center justify-center px-4 py-16">
                <div className="text-center max-w-md">
                    <h1 className="text-2xl font-bold mb-2">Wymagane logowanie</h1>
                    <p className="text-sm text-on-surface-variant mb-4">
                        Musisz być zalogowany, aby przeglądać szczegóły swoich rezerwacji.
                    </p>
                    <Link
                        href={`/login?redirect=/reservations/success?id=${id}`}
                        className="inline-flex px-4 py-2 bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-semibold rounded-xl text-sm min-h-11 transition-colors items-center justify-center"
                    >
                        Zaloguj się
                    </Link>
                </div>
            </div>
        );
    }

    const reservation = await prisma.reservation.findUnique({
        where: { id },
        include: {
            barber: {
                select: {
                    id: true,
                    name: true,
                    imageUrl: true,
                    role: true,
                },
            },
            subscriptionUsage: { select: { id: true } },
            discountRedemption: { select: { amount: true, code: { select: { code: true } } } },
            services: {
                select: {
                    id: true,
                    priceAtBooking: true,
                    duration: true,
                    service: {
                        select: {
                            name: true,
                        },
                    },
                },
            },
        },
    });

    if (!reservation) {
        return (
            <div className="bg-background text-on-surface flex items-center justify-center px-4 py-16">
                <div className="text-center">
                    <h1 className="text-2xl font-bold mb-2">Nie znaleziono tej rezerwacji.</h1>
                    <p className="text-sm text-on-surface-variant mb-4">Sprawdź swoje wizyty w koncie albo zadzwoń do salonu.</p>
                    <Link href="/reservations" className="text-primary underline text-sm">
                        Wróć do kalendarza
                    </Link>
                </div>
            </div>
        );
    }

    const dbUser = await prisma.user.findUnique({
        where: { id: authUser.id },
        select: { role: true },
    });

    const isOwner = reservation.userId === authUser.id;
    const isAdmin = dbUser?.role === "ADMIN";

    if (!isOwner && !isAdmin) {
        return (
            <div className="bg-background text-on-surface flex items-center justify-center px-4 py-16">
                <div className="text-center max-w-md">
                    <h1 className="text-2xl font-bold text-danger-fg mb-2">Ta rezerwacja nie jest Twoja</h1>
                    <p className="text-sm text-on-surface-variant mb-4">
                        Zaloguj się na konto, na które była robiona rezerwacja.
                    </p>
                    <Link href="/profile/appointments" className="text-primary underline text-sm">
                        Moje wizyty
                    </Link>
                </div>
            </div>
        );
    }

    let paymentNotice: "LATE_REFUNDED" | "LATE_REFUND_FAILED" | null = null;
    if (sessionId && reservation.paymentStatus !== "PAID") {
        try {
            const { stripe } = await import("@/lib/stripe");
            const session = await stripe.checkout.sessions.retrieve(sessionId);

            if (session.metadata?.reservationId !== reservation.id) {
                console.error(
                    `[IDOR Guard] Podmieniona sesja Stripe! Session metadata reservationId (${session.metadata?.reservationId}) nie zgadza się z rezerwacją ${reservation.id}`
                );
            } else {
                const outcome = await confirmOnlinePayment(session, "success_page");
                if (outcome.status === "REFUNDED_LATE") paymentNotice = "LATE_REFUNDED";
                if (outcome.status === "REFUND_FAILED") paymentNotice = "LATE_REFUND_FAILED";
                const fresh = await prisma.reservation.findUnique({
                    where: { id: reservation.id },
                    select: { status: true, paymentStatus: true, paymentExpiresAt: true },
                });
                if (fresh) {
                    reservation.status = fresh.status;
                    reservation.paymentStatus = fresh.paymentStatus;
                    reservation.paymentExpiresAt = fresh.paymentExpiresAt;
                }
            }
        } catch (e) {
            console.error("[ReservationSuccessPage] Błąd weryfikacji Stripe session:", e);
        }
    }

    const totalPrice = Number(reservation.totalPrice);
    const totalDuration = reservation.services.reduce((acc, s) => acc + s.duration, 0);
    const start = new Date(reservation.startTime);
    const formattedDate = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(start);
    const formattedTime = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" }).format(start);
    const isPendingPayment = reservation.status === "PENDING_PAYMENT";
    const isExpired =
        reservation.status === "CANCELLED" ||
        (isPendingPayment && reservation.paymentExpiresAt && new Date(reservation.paymentExpiresAt) < new Date());
    const isConfirmed = !isExpired && !isPendingPayment;
    const isVip = Boolean(reservation.subscriptionUsage);

    const [salon, settings] = await Promise.all([
        getPublicSalonProfile().catch(() => null),
        prisma.salonSettings.findUnique({ where: { id: "default" }, select: { minCancelHours: true } }),
    ]);
    const origin = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const event = reservationToEvent(
        {
            id: reservation.id,
            startTime: new Date(reservation.startTime),
            durationMinutes: totalDuration,
            barberName: reservation.barber.name,
            services: reservation.services.map((s) => s.service.name),
        },
        salon,
        origin
    );

    const tone = isExpired ? "danger" : isPendingPayment ? "warning" : "success";
    const ICON = { danger: XCircle, warning: Clock3, success: CheckCircle2 }[tone];
    const ICON_CLS = { danger: "text-danger bg-danger-bg border-danger-border", warning: "text-warning bg-warning-bg border-warning-border", success: "text-primary bg-primary/10 border-primary/30" }[tone];
    const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background";
    const BTN = `min-h-11 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors ${FOCUS}`;

    return (
        <div className="bg-background text-on-surface px-4 py-8 sm:py-12 flex justify-center">
            <div className="w-full max-w-2xl space-y-5">
                <header className="flex items-start gap-4">
                    <span className={`w-12 h-12 shrink-0 rounded-2xl border flex items-center justify-center ${ICON_CLS}`}>
                        <ICON className="w-6 h-6" aria-hidden />
                    </span>
                    <div className="min-w-0">
                        <h1 className="font-headline text-2xl sm:text-3xl font-black tracking-tight">
                            {isExpired ? "Czas na płatność minął" : isPendingPayment ? "Czekamy na płatność" : "Wizyta zarezerwowana"}
                        </h1>
                        <p className="text-sm text-on-surface-variant mt-1">
                            {isExpired
                                ? "Nie odnotowaliśmy płatności w wymaganym czasie, więc termin został zwolniony."
                                : isPendingPayment
                                  ? "Rezerwacja czeka na zaksięgowanie płatności online – zwykle trwa to kilka sekund."
                                  : "Potwierdzenie wysłaliśmy e-mailem. Do zobaczenia w salonie!"}
                        </p>
                    </div>
                </header>

                {paymentNotice && (
                    <div role="alert" className="p-4 bg-warning-bg border border-warning-border rounded-2xl text-warning-fg text-sm">
                        {paymentNotice === "LATE_REFUNDED"
                            ? "Płatność wpłynęła po wygaśnięciu rezerwacji, więc termin nie został potwierdzony. Zwróciliśmy pieniądze automatycznie (zwykle 5–10 dni roboczych)."
                            : "Płatność wpłynęła po wygaśnięciu rezerwacji. Salon zwróci pieniądze ręcznie – skontaktujemy się z Tobą."}
                    </div>
                )}

                <section aria-label="Szczegóły wizyty" className={`rounded-2xl border bg-surface-container overflow-hidden ${isConfirmed ? "border-primary/30" : "border-surface-container-high"}`}>
                    <div className="p-5 sm:p-6 grid gap-5 sm:grid-cols-2 border-b border-surface-container-high">
                        <div className="flex items-center gap-3 min-w-0">
                            <Avatar seed={reservation.barber.id} src={reservation.barber.imageUrl} name={reservation.barber.name} size="lg" />
                            <div className="min-w-0">
                                <p className="text-xs text-on-surface-variant">Barber</p>
                                <p className="font-bold truncate">{reservation.barber.name}</p>
                                <p className="text-xs text-on-surface-variant truncate">{reservation.barber.role || "Barber"}</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-3 min-w-0">
                            <span className="w-12 h-12 shrink-0 rounded-2xl bg-primary/10 border border-primary/30 text-primary flex items-center justify-center">
                                <CalendarClock className="w-6 h-6" aria-hidden />
                            </span>
                            <div className="min-w-0">
                                <p className="text-xs text-on-surface-variant">Termin</p>
                                <p className="font-bold first-letter:uppercase">{formattedDate}</p>
                                <p className="text-sm font-bold text-primary tabular-nums">godz. {formattedTime} · {totalDuration} min</p>
                            </div>
                        </div>
                    </div>

                    <ul className="px-5 sm:px-6 py-4 space-y-2">
                        {reservation.services.map((item) => (
                            <li key={item.id} className="flex justify-between gap-4 text-sm">
                                <span className="text-on-surface">{item.service.name}</span>
                                <span className="tabular-nums text-on-surface-variant">{formatPLN(Number(item.priceAtBooking))}</span>
                            </li>
                        ))}
                        {reservation.discountRedemption && (
                            <li className="flex justify-between gap-4 text-sm text-success-fg">
                                <span>Kod {reservation.discountRedemption.code.code}</span>
                                <span className="tabular-nums">uwzględniony w cenach</span>
                            </li>
                        )}
                    </ul>

                    <div className="px-5 sm:px-6 py-4 bg-surface-container-low border-t border-surface-container-high flex flex-wrap items-center justify-between gap-3">
                        {isVip && totalPrice <= 0 ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium bg-primary/10 border border-primary/30 text-primary">W ramach pakietu VIP</span>
                        ) : (
                            <PaymentBadge method={reservation.paymentMethod} status={reservation.paymentStatus} />
                        )}
                        <p className="flex items-baseline gap-2">
                            <span className="text-xs text-on-surface-variant">Razem</span>
                            <span className="text-2xl font-black text-primary tabular-nums">{formatPLN(totalPrice)}</span>
                        </p>
                    </div>
                </section>

                {isConfirmed && (
                    <section aria-label="Dodaj do kalendarza" className="flex flex-wrap gap-2">
                        <a href={googleCalendarUrl(event)} target="_blank" rel="noopener noreferrer" className={`${BTN} border border-surface-container-high bg-surface-container text-on-surface hover:border-primary/40`}>
                            <CalendarPlus className="w-4 h-4 text-primary" aria-hidden /> Kalendarz Google
                            <span className="sr-only"> (otwiera się w nowej karcie)</span>
                        </a>
                        <a href={`/api/reservations/${reservation.id}/ics`} className={`${BTN} border border-surface-container-high bg-surface-container text-on-surface hover:border-primary/40`}>
                            <Download className="w-4 h-4 text-primary" aria-hidden /> Apple / Outlook (.ics)
                        </a>
                    </section>
                )}

                {isConfirmed && settings && (
                    <p className="text-xs text-on-surface-variant">
                        Zmiana terminu lub bezpłatne odwołanie do {settings.minCancelHours} h przed wizytą – w zakładce „Moje wizyty”. Płatność online zwracamy w całości.
                    </p>
                )}

                <nav aria-label="Co dalej" className="flex flex-col sm:flex-row gap-3 pt-1">
                    {isExpired ? (
                        <Link href="/reservations" className={`${BTN} flex-1 bg-primary text-on-primary hover:bg-primary-hover`}>
                            <CalendarPlus className="w-4 h-4" aria-hidden /> Wybierz termin ponownie
                        </Link>
                    ) : (
                        <Link href="/profile/appointments" className={`${BTN} flex-1 bg-primary text-on-primary hover:bg-primary-hover`}>
                            <ListChecks className="w-4 h-4" aria-hidden /> Moje wizyty
                        </Link>
                    )}
                    <Link href="/" className={`${BTN} border border-surface-container-high text-on-surface hover:bg-surface-container-high`}>
                        <Home className="w-4 h-4" aria-hidden /> Strona główna
                    </Link>
                </nav>
            </div>
        </div>
    );
}
