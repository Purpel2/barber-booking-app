"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
    MapPin,
    Clock,
    Phone,
    Car,
    Train,
    Send,
    ArrowRight,
    Calendar,
    Loader2,
    ChevronDown,
    Sparkles,
} from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { sendContactMessage } from "./actions";
import { MotionFade } from "@/app/components/MotionView";
import { motion, AnimatePresence } from "motion/react";
import type { OpeningHour } from "@/lib/settings/opening-hours-shared";
import { isOpenAt, mapsLinks, summarizeOpeningHours } from "@/lib/settings/opening-hours-format";

export interface ContactSalonProfile {
    name: string;
    addressStreet: string;
    addressPostalCode: string;
    addressCity: string;
    phone: string;
    email: string;
    mapUrl: string | null;
    openingHours: OpeningHour[];
}

function InstagramIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
    return (
        <svg
            className={className}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
            <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
            <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
        </svg>
    );
}

interface InitialUserData {
    fullName: string;
    email: string;
    phone: string;
}

export interface WeekendSpecialOpening {
    date: string;
    barberName: string;
    hours: string;
}

interface ContactClientProps {
    salon: ContactSalonProfile | null;
    initialUserData: InitialUserData | null;
    isLoggedIn: boolean;
    weekendSpecialOpenings?: WeekendSpecialOpening[];
    faqItems?: FaqItem[];
}

const SUBJECT_OPTIONS = [
    "Pytanie o wizytę i usługi",
    "Pakiety członkowskie i subskrypcje",
    "Współpraca i sponsoring",
    "Szkolenia barberskie",
    "Inny temat",
] as const;

interface FaqItem {
    question: string;
    answer: string;
}

/**
 * Widok kontaktu: dane salonu i godziny otwarcia, dojazd z mapą ładowaną po kliknięciu, formularz kontaktowy,
 * przycisk rezerwacji i pytania FAQ.
 */
export default function ContactClient({
    salon,
    initialUserData,
    isLoggedIn,
    weekendSpecialOpenings,
    faqItems,
}: ContactClientProps) {
    const itemsToRender = faqItems ?? [];
    const [isPending, startTransition] = useTransition();
    const [isOpenNow] = useState<boolean>(() => (salon ? isOpenAt(salon.openingHours) : false));
    const [showMap, setShowMap] = useState(false);
    const fullAddress = salon ? `${salon.addressStreet}, ${salon.addressPostalCode} ${salon.addressCity}` : "";
    const maps = salon ? mapsLinks(fullAddress, salon.mapUrl) : null;
    const hoursSummary = salon ? summarizeOpeningHours(salon.openingHours) : [];
    const telHref = salon ? `tel:${salon.phone.replace(/[^\d+]/g, "")}` : "";

    const [name, setName] = useState(initialUserData?.fullName || "");
    const [email, setEmail] = useState(initialUserData?.email || "");
    const [phone, setPhone] = useState(initialUserData?.phone || "");
    const [subject, setSubject] = useState<string>(SUBJECT_OPTIONS[0]);
    const [message, setMessage] = useState("");
    const [isSubmitted, setIsSubmitted] = useState(false);
    const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);
    const [website, setWebsite] = useState("");
    const startedAtRef = useRef(0);
    useEffect(() => {
        startedAtRef.current = Date.now();
    }, []);

    const bookingHref = isLoggedIn ? "/reservations" : "/login?redirect=/reservations";

    const toggleFaq = (index: number) => {
        setOpenFaqIndex((prev) => (prev === index ? null : index));
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (!name.trim()) {
            notify.error("Podaj swoje imię i nazwisko.");
            return;
        }

        if (!email.trim() || !email.includes("@")) {
            notify.error("Podaj poprawny adres e-mail.");
            return;
        }

        if (!message.trim() || message.trim().length < 10) {
            notify.error("Wiadomość musi zawierać co najmniej 10 znaków.");
            return;
        }

        startTransition(async () => {
            const res = await sendContactMessage({
                name: name.trim(),
                email: email.trim(),
                phone: phone.trim() || undefined,
                subject,
                message: message.trim(),
                website,
                startedAt: startedAtRef.current || undefined,
            });

            if (!res.success) {
                notify.error(res.message);
                return;
            }

            notify.success("Wiadomość wysłana. Odpowiemy zwykle w ciągu 24 godzin.");
            setIsSubmitted(true);
            setMessage("");

            if (!initialUserData) {
                setName("");
                setEmail("");
                setPhone("");
            }
        });
    };

    return (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8 font-body">
            <header className="mb-6 md:mb-8 text-center sm:text-left">
                <span className="font-label text-xs tracking-widest uppercase text-primary font-bold block mb-1">
                    BĄDŹMY W KONTAKCIE
                </span>
                <h1 className="font-headline text-3xl sm:text-4xl md:text-5xl font-black uppercase tracking-tight text-on-surface">
                    KONTAKT I <span className="text-primary">DOJAZD</span>
                </h1>
            </header>

            <section className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 mb-8 md:mb-10">
                <MotionFade
                    delay={0.05}
                    className="bg-surface-container-low border border-surface-container-high rounded-xl p-5 sm:p-6 flex flex-col justify-between hover:border-primary/40 transition-all duration-300 shadow-md group"
                >
                    <div>
                        <div className="w-9 h-9 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary mb-3.5 group-hover:scale-105 transition-transform">
                            <MapPin className="w-4.5 h-4.5" />
                        </div>
                        <span className="font-label text-xs tracking-widest uppercase text-primary font-bold block mb-1">
                            Adres Salonu
                        </span>
                        <h2 className="font-headline text-base sm:text-lg font-bold text-on-surface mb-1">
                            {salon?.addressStreet ?? "Adres wkrótce"}
                        </h2>
                        <p className="text-on-surface-variant text-xs sm:text-sm leading-relaxed mb-3">
                            {salon ? `${salon.addressPostalCode} ${salon.addressCity}` : ""}
                        </p>
                    </div>
                    <a
                        href={maps?.openUrl ?? "https://www.google.com/maps"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-primary font-headline font-bold text-xs uppercase tracking-wider hover:underline pt-3 border-t border-surface-container-high/60 group/link"
                    >
                        <span>Otwórz w Google Maps</span>
                        <ArrowRight className="w-3 h-3 group-hover/link:translate-x-1 transition-transform" />
                    </a>
                </MotionFade>

                <MotionFade
                    delay={0.1}
                    className="bg-surface-container-low border border-surface-container-high rounded-xl p-5 sm:p-6 flex flex-col justify-between hover:border-primary/40 transition-all duration-300 shadow-md group"
                >
                    <div>
                        <div className="flex items-center justify-between mb-3.5">
                            <div className="w-9 h-9 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary group-hover:scale-105 transition-transform">
                                <Clock className="w-4.5 h-4.5" />
                            </div>
                            {hoursSummary.length > 0 && (
                                <span
                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${isOpenNow
                                        ? "bg-success-bg text-success-fg border border-success-border"
                                        : "bg-danger-bg text-danger-fg border border-danger-border"
                                        }`}
                                >
                                    <span
                                        className={`w-1.5 h-1.5 rounded-full ${isOpenNow ? "bg-success animate-pulse" : "bg-danger"
                                            }`}
                                    />
                                    {isOpenNow ? "Otwarte" : "Zamknięte"}
                                </span>
                            )}
                        </div>
                        {hoursSummary.length === 0 && (
                            <p className="text-xs sm:text-sm text-on-surface-variant mb-3">Godziny otwarcia potwierdzimy telefonicznie.</p>
                        )}
                        <dl className="text-xs sm:text-sm leading-relaxed mb-3 space-y-0.5">
                            {hoursSummary.map((g) => (
                                <div key={g.days} className="flex justify-between gap-3">
                                    <dt className="text-on-surface-variant">{g.days}</dt>
                                    <dd className={g.hours ? "font-bold text-on-surface tabular-nums" : "text-danger-fg font-medium"}>{g.hours ?? "Nieczynne"}</dd>
                                </div>
                            ))}
                        </dl>

                        {weekendSpecialOpenings && weekendSpecialOpenings.length > 0 && (
                            <div className="mb-3 p-2.5 rounded-xl bg-warning-bg border border-warning-border text-warning-fg text-xs font-medium space-y-1 animate-in fade-in">
                                <div className="font-bold flex items-center gap-1.5 text-warning-fg">
                                    <Sparkles className="w-3.5 h-3.5 text-warning-fg shrink-0" />
                                    <span>Wyjątkowo otwarte w weekend:</span>
                                </div>
                                {weekendSpecialOpenings.map((ws, idx) => (
                                    <div key={idx} className="text-xs text-on-surface">
                                        • <strong>{new Intl.DateTimeFormat("pl-PL", { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${ws.date}T12:00:00Z`))}</strong> ({ws.hours}) – {ws.barberName}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                    <Link
                        href={bookingHref}
                        className="inline-flex items-center gap-1.5 text-primary font-headline font-bold text-xs uppercase tracking-wider hover:underline pt-3 border-t border-surface-container-high/60 group/link"
                    >
                        <span>Zarezerwuj termin</span>
                        <ArrowRight className="w-3 h-3 group-hover/link:translate-x-1 transition-transform" />
                    </Link>
                </MotionFade>

                <MotionFade
                    delay={0.15}
                    className="bg-surface-container-low border border-surface-container-high rounded-xl p-5 sm:p-6 flex flex-col justify-between hover:border-primary/40 transition-all duration-300 shadow-md group"
                >
                    <div>
                        <div className="w-9 h-9 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary mb-3.5 group-hover:scale-105 transition-transform">
                            <Phone className="w-4.5 h-4.5" />
                        </div>
                        <span className="font-label text-xs tracking-widest uppercase text-primary font-bold block mb-1">
                            Kontakt Bezpośredni
                        </span>
                        <h2 className="font-headline text-base sm:text-lg font-bold text-on-surface mb-1">
                            {salon && (
                                <a href={telHref} className="hover:text-primary transition-colors">
                                    {salon.phone}
                                </a>
                            )}
                        </h2>
                        <p className="text-on-surface-variant text-xs sm:text-sm leading-relaxed mb-3">
                            {salon && (
                                <a href={`mailto:${salon.email}`} className="hover:text-primary transition-colors block break-all">
                                    {salon.email}
                                </a>
                            )}
                            <span className="text-on-surface-variant/70 text-xs flex items-center gap-1 mt-0.5">
                                <InstagramIcon className="w-3 h-3 text-primary/80" />
                                @freshcut_gdansk
                            </span>
                        </p>
                    </div>
                    <div className="pt-3 border-t border-surface-container-high/60 text-xs text-on-surface-variant/70">
                        Odbieramy w godzinach pracy salonu
                    </div>
                </MotionFade>
            </section>

            <section className="mb-8 md:mb-10">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
                    <MotionFade
                        delay={0.1}
                        className="lg:col-span-7 bg-surface-container-low rounded-xl overflow-hidden border border-surface-container-high shadow-md min-h-70 sm:min-h-80 lg:min-h-85 relative"
                    >
                        {showMap && maps?.embedUrl ? (
                            <iframe
                                title={`Lokalizacja ${salon?.name ?? "salonu"} – ${fullAddress}`}
                                src={maps.embedUrl}
                                className="w-full h-full min-h-70 sm:min-h-80 lg:min-h-85 border-0 block"
                                loading="lazy"
                                referrerPolicy="no-referrer-when-downgrade"
                            />
                        ) : (
                            <div className="w-full h-full min-h-70 sm:min-h-80 lg:min-h-85 flex flex-col items-center justify-center gap-3 p-6 text-center bg-surface-container">
                                <p className="text-sm text-on-surface-variant max-w-xs">{fullAddress}</p>
                                <div className="flex flex-wrap items-center justify-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowMap(true)}
                                        className="inline-flex min-h-11 px-5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-sm font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background items-center justify-center"
                                    >
                                        Pokaż mapę
                                    </button>
                                    <a
                                        href={maps?.openUrl ?? "https://www.google.com/maps"}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="min-h-11 inline-flex items-center px-4 rounded-xl text-sm font-semibold text-on-surface-variant hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                        Otwórz w Google Maps
                                    </a>
                                </div>
                            </div>
                        )}
                        <div className="absolute top-3 left-3 bg-background/95 backdrop-blur-md px-3 py-1.5 rounded-lg border border-outline-variant/30 text-xs font-semibold flex items-center gap-1.5 shadow-md pointer-events-none">
                            <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                            <span>{salon ? `${salon.name} – ${salon.addressStreet}` : "Fresh Cut"}</span>
                        </div>
                    </MotionFade>

                    <MotionFade
                        delay={0.15}
                        className="lg:col-span-5 bg-surface-container-low border border-surface-container-high rounded-xl p-5 sm:p-6 flex flex-col justify-center shadow-md"
                    >
                        <div>
                            <span className="font-label text-xs tracking-widest uppercase text-primary font-bold mb-1.5 block">
                                DOJAZD I PARKING
                            </span>
                            <h2 className="font-headline text-lg sm:text-xl font-black uppercase tracking-tight text-on-surface mb-4">
                                Jak do nas dotrzeć?
                            </h2>

                            <div className="space-y-3.5 text-xs sm:text-sm">
                                <div className="flex items-start gap-3">
                                    <div className="w-8 h-8 rounded-lg bg-surface-container-high border border-outline-variant/20 flex items-center justify-center shrink-0 text-primary">
                                        <Car className="w-4 h-4" />
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-on-surface text-xs sm:text-sm mb-0.5">Samochodem</h3>
                                        <p className="text-on-surface-variant text-xs leading-relaxed">
                                            Wygodny zjazd z al. Grunwaldzkiej. Bezpłatne miejsca na parkingu kampusu.
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-start gap-3">
                                    <div className="w-8 h-8 rounded-lg bg-surface-container-high border border-outline-variant/20 flex items-center justify-center shrink-0 text-primary">
                                        <Train className="w-4 h-4" />
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-on-surface text-xs sm:text-sm mb-0.5">SKM / PKP Gdańsk Zaspa</h3>
                                        <p className="text-on-surface-variant text-xs leading-relaxed">
                                            5 minut spacerem (ok. 450 m) od peronu SKM Gdańsk Zaspa.
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-start gap-3">
                                    <div className="w-8 h-8 rounded-lg bg-surface-container-high border border-outline-variant/20 flex items-center justify-center shrink-0 text-primary">
                                        <MapPin className="w-4 h-4" />
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-on-surface text-xs sm:text-sm mb-0.5">Wejście do salonu</h3>
                                        <p className="text-on-surface-variant text-xs leading-relaxed">
                                            Główne wejście do budynku Merito, parter obok recepcji ze złotym szyldem.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </MotionFade>
                </div>
            </section>

            <section id="formularz" className="mb-8 md:mb-10 scroll-mt-24">
                <MotionFade className="bg-surface-container-low border border-surface-container-high rounded-xl p-5 sm:p-8 md:p-10 shadow-md">
                    <div className="max-w-2xl mx-auto">
                        <div className="text-center mb-6">
                            <span className="font-label text-xs tracking-widest uppercase text-primary font-bold mb-1.5 block">
                                NAPISZ WIADOMOŚĆ
                            </span>
                            <h2 className="font-headline text-2xl sm:text-3xl font-black uppercase tracking-tight text-on-surface mb-1.5">
                                Masz pytanie? <span className="text-primary">Skontaktuj się</span>
                            </h2>
                            <p className="text-on-surface-variant text-xs sm:text-sm">
                                Odpowiadamy zwykle w ciągu 24 godzin.
                            </p>
                        </div>

                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label htmlFor="contact-name" className="field-label">
                                        Imię i nazwisko <span className="text-primary">*</span>
                                    </label>
                                    <input
                                        id="contact-name"
                                        type="text"
                                        required
                                        maxLength={80}
                                        autoComplete="name"
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        placeholder="np. Jan Kowalski"
                                        className="input-field transition-all focus:ring-2 focus:ring-primary/40 focus:border-primary"
                                    />
                                </div>

                                <div>
                                    <label htmlFor="contact-email" className="field-label">
                                        Adres E-mail <span className="text-primary">*</span>
                                    </label>
                                    <input
                                        id="contact-email"
                                        type="email"
                                        required
                                        maxLength={254}
                                        autoComplete="email"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        placeholder="np. jan@example.com"
                                        className="input-field transition-all focus:ring-2 focus:ring-primary/40 focus:border-primary"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label htmlFor="contact-phone" className="field-label flex items-center justify-between">
                                        <span>Numer telefonu</span>
                                        <span className="ml-2 text-xs text-on-surface-variant/60 font-normal lowercase">(opcjonalnie)</span>
                                    </label>
                                    <input
                                        id="contact-phone"
                                        type="tel"
                                        maxLength={19}
                                        pattern="\+?[0-9][0-9 ()\-]{7,18}"
                                        title="Cyfry, spacje i znak +, np. +48 500 600 700"
                                        autoComplete="tel"
                                        value={phone}
                                        onChange={(e) => setPhone(e.target.value)}
                                        placeholder="np. +48 500 600 700"
                                        className="input-field transition-all focus:ring-2 focus:ring-primary/40 focus:border-primary"
                                    />
                                </div>

                                <div>
                                    <label htmlFor="contact-subject" className="field-label">
                                        Temat zapytania <span className="text-primary">*</span>
                                    </label>
                                    <select
                                        id="contact-subject"
                                        value={subject}
                                        onChange={(e) => setSubject(e.target.value)}
                                        className="input-field cursor-pointer transition-all focus:ring-2 focus:ring-primary/40 focus:border-primary"
                                    >
                                        {SUBJECT_OPTIONS.map((opt) => (
                                            <option key={opt} value={opt} className="bg-surface-container-high text-on-surface">
                                                {opt}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label htmlFor="contact-message" className="field-label">
                                    Treść wiadomości <span className="text-primary">*</span>
                                </label>
                                <textarea
                                    id="contact-message"
                                    required
                                    rows={4}
                                    maxLength={2000}
                                    aria-describedby="contact-message-count"
                                    value={message}
                                    onChange={(e) => setMessage(e.target.value)}
                                    placeholder="W czym możemy Ci pomóc? Opisz szczegóły..."
                                    className="input-field resize-none leading-relaxed transition-all focus:ring-2 focus:ring-primary/40 focus:border-primary"
                                />
                                <p id="contact-message-count" className="mt-1 text-right text-xs text-on-surface-variant tabular-nums">
                                    {message.length}/2000
                                </p>
                            </div>

                            <div aria-hidden="true" className="absolute -left-2500 w-px h-px overflow-hidden">
                                <label htmlFor="contact-website">Strona WWW</label>
                                <input id="contact-website" name="website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                            </div>

                            <div className="pt-1">
                                <button
                                    type="submit"
                                    disabled={isPending}
                                    className="w-full py-3 px-6 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-headline font-bold text-xs sm:text-sm tracking-widest uppercase transition-all duration-200 cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transform-gpu min-h-11"
                                >
                                    {isPending ? (
                                        <>
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                            <span>Wysyłanie wiadomości...</span>
                                        </>
                                    ) : (
                                        <>
                                            <Send className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                                            <span>Wyślij wiadomość</span>
                                        </>
                                    )}
                                </button>
                            </div>

                            {isSubmitted && (
                                <p className="text-center text-xs text-primary font-medium animate-in fade-in">
                                    ✓ Dziękujemy! Wiadomość została przesłana do zespołu Fresh Cut.
                                </p>
                            )}
                        </form>
                    </div>
                </MotionFade>
            </section>

            <section className="mb-8 md:mb-12">
                <MotionFade className="w-full rounded-xl bg-surface-container-low border border-surface-container-high p-5 sm:p-6 md:p-7 flex flex-col sm:flex-row items-center justify-between gap-5 shadow-md">
                    <div className="max-w-xl text-center sm:text-left">
                        <span className="font-label text-xs tracking-widest uppercase text-primary font-bold mb-1 block">
                            REZERWACJA ONLINE
                        </span>
                        <h2 className="font-headline text-xl sm:text-2xl font-black uppercase tracking-tight text-on-surface mb-1">
                            ZAREZERWUJ WIZYTĘ <span className="text-primary">JUŻ TERAZ</span>
                        </h2>
                        <p className="text-on-surface-variant text-xs sm:text-sm leading-relaxed">
                            Wybierz barbera, usługę oraz dogodną godzinę w kalendarzu online.
                        </p>
                    </div>

                    <div className="shrink-0 w-full sm:w-auto">
                        <Link
                            href={bookingHref}
                            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-6 py-3 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-headline font-bold text-xs tracking-widest uppercase transition-all cursor-pointer min-h-11"
                        >
                            <Calendar className="w-4 h-4" />
                            <span>Umów wizytę</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                    </div>
                </MotionFade>
            </section>

            {itemsToRender.length > 0 && (
                <section className="mb-12">
                    <MotionFade className="bg-surface-container-low border border-surface-container-high rounded-xl p-5 sm:p-8 md:p-10 shadow-md">
                        <div className="text-center mb-8">
                            <span className="font-label text-xs tracking-widest uppercase text-primary font-bold mb-1.5 block">
                                NAJCZĘŚCIEJ ZADAWANE PYTANIA
                            </span>
                            <h2 className="font-headline text-2xl sm:text-3xl font-black uppercase tracking-tight text-on-surface mb-2">
                                CZĘSTE <span className="text-primary">PYTANIA</span>
                            </h2>
                            <p className="text-on-surface-variant text-xs sm:text-sm max-w-lg mx-auto leading-relaxed">
                                Wizyty, płatności, dojazd i zasady w salonie.
                            </p>
                        </div>

                        <div className="max-w-3xl mx-auto divide-y divide-outline-variant/15">
                            {itemsToRender.map((faq, index) => {
                                const isOpen = openFaqIndex === index;

                                return (
                                    <div key={index} className="py-4 first:pt-0 last:pb-0">
                                        <button
                                            type="button"
                                            onClick={() => toggleFaq(index)}
                                            className="w-full flex items-center justify-between text-left gap-4 py-2 text-on-surface hover:text-primary transition-colors cursor-pointer group"
                                            aria-expanded={isOpen}
                                        >
                                            <div className="flex items-center gap-3">
                                                <span className="text-xs font-mono font-bold text-primary/70 shrink-0">
                                                    {String(index + 1).padStart(2, "0")}.
                                                </span>
                                                <span className="font-headline font-bold text-sm sm:text-base leading-snug">
                                                    {faq.question}
                                                </span>
                                            </div>
                                            <div
                                                className={`shrink-0 w-7 h-7 rounded-full bg-surface-container-high border border-outline-variant/20 flex items-center justify-center transition-transform duration-200 ${isOpen ? "rotate-180 bg-primary/20 text-primary border-primary/40" : "text-on-surface-variant group-hover:text-primary"
                                                    }`}
                                            >
                                                <ChevronDown className="w-4 h-4" />
                                            </div>
                                        </button>

                                        <AnimatePresence initial={false}>
                                            {isOpen && (
                                                <motion.div
                                                    initial={{ height: 0, opacity: 0 }}
                                                    animate={{ height: "auto", opacity: 1 }}
                                                    exit={{ height: 0, opacity: 0 }}
                                                    transition={{ duration: 0.25, ease: [0.21, 0.47, 0.32, 0.98] }}
                                                    className="overflow-hidden"
                                                >
                                                    <div className="pt-2 pb-2 pl-8 pr-4 text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                                                        {faq.answer}
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>
                                );
                            })}
                        </div>
                    </MotionFade>
                </section>
            )}
        </div>
    );
}
