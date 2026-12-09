"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Clock, ArrowRight, Crown, Phone, Tag } from "lucide-react";
import type { VipBenefitType } from "@/lib/membership/vip-benefit";
import { motion } from "motion/react";

export type ServiceItem = {
    id: string;
    name: string;
    category: "HAIR" | "BEARD" | "COMBO" | "CARE";
    description: string;
    price: number;
    discountedPrice?: number;
    promoBadge?: string;
    offPeakOffers?: string[];
    duration: number;
    imageUrl: string | null;
    onlineBookable?: boolean;
    vipBenefit?: VipBenefitType | null;
};

export type ServicesVipSummary = {
    planName: string;
    fullRemaining: number;
    refreshRemaining: number;
    refreshTotal: number;
    until: string;
};

import { formatDate, formatPLN, pluralPl } from "@/lib/format";

interface ServicesViewProps {
    services: ServiceItem[];
    isLoggedIn: boolean;
    salonPhone?: string | null;
    vip?: ServicesVipSummary | null;
}

const CATEGORIES = [
    { id: "ALL", label: "Wszystkie" },
    { id: "HAIR", label: "Włosy" },
    { id: "BEARD", label: "Broda" },
    { id: "COMBO", label: "Pakiety" },
    { id: "CARE", label: "Pielęgnacja" },
] as const;

function formatPrice(amount: number): string {
    return formatPLN(amount, {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
    });
}

/** Tekst paska Klubu VIP: pozostałe wizyty i odświeżenia w bieżącym okresie. */
function vipBalanceText(vip: ServicesVipSummary): string {
    const until = formatDate(vip.until, "d MMMM");
    const parts = [`${vip.fullRemaining} ${pluralPl(vip.fullRemaining, "wizyta", "wizyty", "wizyt")}`];
    if (vip.refreshTotal > 0) parts.push(`${vip.refreshRemaining} ${pluralPl(vip.refreshRemaining, "odświeżenie", "odświeżenia", "odświeżeń")}`);
    if (vip.fullRemaining === 0 && vip.refreshRemaining === 0) return `Pula na ten okres wykorzystana. Nowa od ${until}.`;
    return `${pluralPl(vip.fullRemaining, "Została", "Zostały", "Zostało")} Ci ${parts.join(" i ")} do ${until}.`;
}

/**
 * Cennik w kartach z filtrem kategorii: nazwa, cena, czas trwania, opis i przycisk rezerwacji
 * (niezalogowanego klienta kieruje na logowanie). Na końcu karta Klubu VIP.
 * @param services - Usługi do wyświetlenia.
 * @param isLoggedIn - Czy klient jest zalogowany.
 * @param salonPhone - Telefon salonu do kontaktu albo null.
 * @param vip - Saldo pakietu VIP zalogowanego klienta albo null.
 * @returns Widok cennika.
 */
export default function ServicesView({ services, isLoggedIn, salonPhone = null, vip = null }: ServicesViewProps) {
    const [selectedCategory, setSelectedCategory] = useState<string>("ALL");

    const filteredServices = selectedCategory === "ALL"
        ? services
        : services.filter((s) => s.category === selectedCategory);

    return (
        <div>
            {vip && (
                <div className="mb-8 flex items-start gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4" data-testid="services-vip-balance">
                    <span className="shrink-0 rounded-xl bg-primary p-2 text-on-primary" aria-hidden>
                        <Crown className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                        <p className="text-sm font-bold text-on-surface">
                            Klub VIP · {vip.planName}: <span className="font-semibold">{vipBalanceText(vip)}</span>
                        </p>
                        <p className="text-xs text-on-surface-variant mt-0.5">Z pakietu: jedna usługa główna na wizytę.</p>
                    </div>
                </div>
            )}
            <div className="flex flex-wrap items-center gap-2 md:gap-3 mb-12 border-b border-outline-variant/10 pb-6 relative">
                {CATEGORIES.map((tab) => {
                    const isActive = selectedCategory === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setSelectedCategory(tab.id)}
                            className={`relative px-5 py-2.5 rounded-full font-headline text-xs tracking-wider uppercase font-bold transition-colors duration-200 cursor-pointer ${isActive
                                ? "text-on-primary"
                                : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high/60 border border-outline-variant/10"
                                }`}
                        >
                            {isActive && (
                                <motion.div
                                    layoutId="activeCategoryPill"
                                    transition={{ type: "spring", stiffness: 400, damping: 32 }}
                                    className="absolute inset-0 bg-primary rounded-full shadow-lg shadow-primary/20 z-0"
                                />
                            )}
                            <span className="relative z-10">{tab.label}</span>
                        </button>
                    );
                })}
            </div>

            <motion.div
                key={selectedCategory}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: "easeOut" }}
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8"
            >
                {filteredServices.length > 0 ? (
                    filteredServices.map((service, index) => {
                        const reservationPath = `/reservations?serviceId=${encodeURIComponent(service.id)}`;
                        const phoneOnly = service.onlineBookable === false;
                        const bookingUrl = phoneOnly
                            ? salonPhone
                                ? `tel:${salonPhone.replace(/\s+/g, "")}`
                                : "/contact"
                            : isLoggedIn
                              ? reservationPath
                              : `/login?redirect=${encodeURIComponent(reservationPath)}`;
                        const ctaLabel = phoneOnly ? "Umów telefonicznie" : "Zarezerwuj";

                        return (
                            <article
                                key={service.id}
                                className="group relative flex flex-col bg-surface-container-low rounded-2xl has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-primary has-[a:focus-visible]:ring-offset-2 has-[a:focus-visible]:ring-offset-background overflow-hidden border border-surface-container-high hover:border-primary/50 transition-all duration-300 shadow-xl hover:-translate-y-1.5 hover:shadow-2xl hover:shadow-primary/5"
                            >
                                <div className="relative h-60 w-full overflow-hidden rounded-t-2xl bg-surface-input transform-gpu">
                                    <div className="absolute inset-0 w-full h-full overflow-hidden transform-gpu">
                                        <Image
                                            src={service.imageUrl || "/images/placeholder.webp"}
                                            alt={service.name}
                                            fill
                                            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                                            priority={index < 3}
                                            className="object-cover grayscale-65 group-hover:grayscale-0 group-hover:scale-105 transition-all duration-500 transform-gpu"
                                        />
                                    </div>
                                    {service.vipBenefit && (
                                        <div className="absolute top-3.5 right-3.5 z-20 px-3 py-1.5 rounded-xl bg-primary text-on-primary text-xs font-black uppercase tracking-wider shadow-lg shadow-primary/30 flex items-center gap-1.5" data-testid="vip-badge">
                                            <Crown className="w-3.5 h-3.5" aria-hidden />
                                            <span>{service.vipBenefit === "REFRESH_SERVICE" ? "VIP · odświeżenie" : "VIP"}</span>
                                        </div>
                                    )}
                                    {service.promoBadge && !service.vipBenefit && (
                                        <div className="absolute top-3.5 left-3.5 z-20 px-3 py-1.5 rounded-xl bg-danger-solid text-on-danger text-xs font-black uppercase tracking-wider shadow-lg shadow-danger/30 flex items-center gap-1.5" data-testid="promo-badge">
                                            <Tag className="w-3.5 h-3.5" aria-hidden />
                                            <span>Promocja {service.promoBadge}</span>
                                        </div>
                                    )}
                                    <div className="absolute inset-x-0 -bottom-1 h-10 bg-linear-to-t from-surface-container-low via-surface-container-low/10 to-transparent pointer-events-none z-10" />
                                </div>

                                <div className="p-6 flex flex-col grow">
                                    <div className="flex justify-between items-start mb-3 gap-4">
                                        <h2 className="font-headline text-xl font-bold tracking-tight text-on-surface group-hover:text-primary transition-colors">
                                            <Link
                                                href={bookingUrl}
                                                className="after:absolute after:inset-0 after:z-30 after:rounded-2xl after:content-[''] focus-visible:outline-none"
                                                aria-label={`${ctaLabel}: ${service.name}`}
                                            >
                                                {service.name}
                                            </Link>
                                        </h2>
                                        <div className="flex flex-col items-end shrink-0">
                                            {service.vipBenefit ? (
                                                <>
                                                    <span className="font-label text-xs text-on-surface-variant/70 line-through">
                                                        {formatPrice(service.price)}
                                                    </span>
                                                    <span className="font-headline text-xl text-primary font-black whitespace-nowrap transition-transform duration-300 group-hover:scale-105">
                                                        {formatPrice(0)}
                                                    </span>
                                                    <span className="sr-only">w ramach pakietu VIP</span>
                                                </>
                                            ) : service.discountedPrice !== undefined ? (
                                                <>
                                                    <span className="font-label text-xs text-on-surface-variant/70 line-through">
                                                        {formatPrice(service.price)}
                                                    </span>
                                                    <span className="font-headline text-xl text-primary font-black whitespace-nowrap transition-transform duration-300 group-hover:scale-105">
                                                        {formatPrice(service.discountedPrice)}
                                                    </span>
                                                </>
                                            ) : (
                                                <span className="font-headline text-xl text-primary font-black whitespace-nowrap transition-transform duration-300 group-hover:scale-105">
                                                    {formatPrice(service.price)}
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <p className="font-body text-on-surface-variant text-sm leading-relaxed mb-6 grow">
                                        {service.description}
                                    </p>
                                    {!service.vipBenefit && service.offPeakOffers && service.offPeakOffers.length > 0 && (
                                        <p className="mb-4 -mt-2 inline-flex items-center gap-1.5 self-start rounded-xl border border-outline-variant/30 bg-surface-container-high px-2.5 py-1 text-xs font-semibold text-on-surface">
                                            <Tag className="w-3.5 h-3.5 text-primary" aria-hidden />
                                            Taniej: {service.offPeakOffers.join(" · ")}
                                        </p>
                                    )}

                                    <div className="flex items-center justify-between pt-4 border-t border-surface-container-high mt-auto">
                                        <div className="flex items-center text-on-surface-variant/70 font-label text-xs tracking-wider font-semibold">
                                            <Clock className="w-4 h-4 mr-2 text-primary/70" />
                                            {service.duration} min
                                        </div>

                                        <span
                                            aria-hidden="true"
                                            className="inline-flex items-center gap-1.5 min-h-11 bg-primary/10 text-primary border border-primary/30 px-4 rounded-xl font-headline font-bold text-xs tracking-wider uppercase group-hover:bg-primary group-hover:text-on-primary transition-all duration-200"
                                        >
                                            <span>{ctaLabel}</span>
                                            {phoneOnly ? (
                                                <Phone className="w-3.5 h-3.5" />
                                            ) : (
                                                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1.5 transition-transform duration-200" />
                                            )}
                                        </span>
                                    </div>
                                </div>
                            </article>
                        );
                    })
                ) : (
                    <div className="col-span-full text-center text-on-surface-variant text-sm py-16">
                        Brak usług w wybranej kategorii.
                    </div>
                )}

                <div
                    className="group relative flex flex-col justify-end bg-linear-to-b from-surface-warm to-surface-warm-deep border border-primary/40 rounded-2xl overflow-hidden p-8 min-h-95 shadow-2xl hover:border-primary/60 transition-all duration-300"
                >
                    <div className="absolute inset-0 z-0 pointer-events-none">
                        <Image
                            src="/images/texture_bg.webp"
                            alt="Texture background"
                            fill
                            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                            quality={80}
                            className="object-cover opacity-45 mix-blend-overlay group-hover:scale-105 transition-transform duration-700 ease-out"
                        />
                        <div className="absolute -top-24 -right-24 w-64 h-64 bg-primary/15 rounded-full blur-3xl pointer-events-none" />
                        <div className="absolute inset-0 bg-linear-to-t from-surface-warm-ink/90 via-surface-warm-ink/30 to-transparent" />
                    </div>

                    <div className="relative z-10">
                        <span className="text-primary font-label text-xs uppercase tracking-[0.25em] font-bold block mb-2">
                            Klub VIP
                        </span>
                        <h3 className="font-headline text-3xl font-black tracking-tight text-on-surface leading-tight mb-3">
                            STAŁA OPŁATA<br />CO MIESIĄC
                        </h3>
                        <p className="font-body text-on-surface-variant text-sm mb-6 max-w-xs leading-relaxed">
                            Płacisz raz w miesiącu, a wizyty z pakietu masz w cenie. Szczegóły i limity wizyt znajdziesz przy każdym planie.
                        </p>
                        <Link
                            href="/membership"
                            className="inline-flex items-center justify-center w-full bg-primary text-on-primary px-6 py-3.5 rounded-xl font-headline font-bold text-xs uppercase tracking-widest hover:brightness-110 active:scale-[0.98] transition-all shadow-lg shadow-primary/20 cursor-pointer"
                        >
                            Zobacz plany
                        </Link>
                    </div>
                </div>
            </motion.div>
        </div>
    );
}
