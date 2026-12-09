"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { Sparkles, BadgeCheck } from "lucide-react";

export interface MembershipPlanItem {
    id: string;
    name: string;
    price: number;
    interval: string;
    isPopular: boolean;
    features: string[];
    checkoutAvailable: boolean;
    promo?: { name: string; label: string; firstMonthPrice: number } | null;
}

export interface CurrentMembershipInfo {
    planId: string;
    planName: string;
    statusText: string;
    blocksCheckout: boolean;
}

interface MembershipPlansProps {
    plans: MembershipPlanItem[];
    isLoggedIn: boolean;
    current?: CurrentMembershipInfo | null;
}

const MANAGE_HREF = "/profile/billing";

/**
 * Siatka kart planów Klubu VIP: nazwa, cena, korzyści i przycisk zakupu albo logowania.
 * Popularny plan jest wyróżniony, a plan klienta ma przycisk zarządzania subskrypcją.
 * @param plans - Plany do wyświetlenia.
 * @param isLoggedIn - Czy użytkownik jest zalogowany.
 * @param current - Bieżące członkostwo klienta albo null.
 * @returns Siatka kart planów.
 */
export default function MembershipPlans({ plans, isLoggedIn, current = null }: MembershipPlansProps) {
    const getCheckoutUrl = (planId: string) => {
        const target = `/membership/checkout?plan=${encodeURIComponent(planId)}`;
        return isLoggedIn ? target : `/login?redirect=${encodeURIComponent(target)}`;
    };

    return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 items-stretch">
            {plans.map((plan, index) => {
                const isCurrent = current?.planId === plan.id;
                const isPopular = plan.isPopular && !current;
                const isHighlighted = isPopular || isCurrent;
                const promo = isCurrent || current?.blocksCheckout ? null : plan.promo;

                return (
                    <motion.div
                        key={plan.id}
                        initial={{ opacity: 0, y: 35 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, margin: "-40px" }}
                        transition={{
                            duration: 0.55,
                            delay: index * 0.12,
                            ease: [0.21, 0.47, 0.32, 0.98],
                        }}
                        className={`p-8 md:p-10 rounded-2xl relative group flex flex-col justify-between h-full transition-[background-color,border-color,box-shadow] duration-300 border ${isHighlighted
                                ? "bg-surface-container-high border-2 border-primary shadow-[0_20px_50px_rgba(233,193,118,0.1)] lg:scale-105 z-10"
                                : "bg-surface-container-low hover:bg-surface-container-high border-outline-variant/10"
                            }`}
                    >
                        {isPopular && (
                            <>
                                <div className="absolute -inset-0.5 rounded-2xl overflow-hidden pointer-events-none z-10">
                                    <div className="absolute top-0 bottom-0 left-0 w-3/4 -translate-x-full animate-card-shimmer shimmer-flare" />
                                </div>
                                <div className="absolute -top-4 left-1/2 -translate-x-1/2 bg-primary text-on-primary px-4 py-1.5 font-bold text-xs uppercase tracking-widest whitespace-nowrap shadow-lg z-20">
                                    Najczęściej wybierany
                                </div>
                            </>
                        )}
                        {isCurrent && (
                            <div className="absolute -top-4 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 bg-primary text-on-primary px-4 py-1.5 font-bold text-xs uppercase tracking-widest whitespace-nowrap shadow-lg z-20">
                                <BadgeCheck className="w-4 h-4" aria-hidden />
                                Twój plan
                            </div>
                        )}

                        <div>
                            <h2 className="font-headline text-3xl font-black uppercase tracking-tight mb-2">
                                {plan.name}
                            </h2>
                            {promo ? (
                                <div className="mb-6">
                                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-black uppercase tracking-wider bg-danger-solid text-on-danger mb-3 shadow-sm shadow-danger/30">
                                        <Sparkles className="w-3.5 h-3.5" aria-hidden />
                                        <span>
                                            {promo.name}: {promo.label} na 1. miesiąc
                                        </span>
                                    </div>
                                    <div className="flex items-baseline gap-2 flex-wrap">
                                        <span className="line-through text-on-surface-variant/60 text-2xl font-bold">{plan.price} zł</span>
                                        <span className={`font-black text-primary ${isPopular ? "text-5xl" : "text-4xl"}`}>{promo.firstMonthPrice} zł</span>
                                    </div>
                                    <p className="text-sm text-on-surface-variant mt-1">
                                        za pierwszy miesiąc, potem {plan.price} zł / {plan.interval}
                                    </p>
                                </div>
                            ) : (
                                <p
                                    className={`text-5xl font-black mb-6 ${isPopular ? "text-primary" : "text-primary text-4xl"
                                        }`}
                                >
                                    {plan.price} zł{" "}
                                    <span className="text-sm text-on-surface-variant font-normal tracking-normal uppercase">
                                        / {plan.interval}
                                    </span>
                                </p>
                            )}
                            <ul className="space-y-4 mb-10">
                                {plan.features.map((displayFeature, idx) => {

                                    return (
                                        <li
                                            key={idx}
                                            className="flex items-start gap-3 group/feature transition-colors"
                                        >
                                            <span className="text-primary font-bold inline-block transform-gpu group-hover/feature:scale-125 transition-transform duration-200 select-none">
                                                ✓
                                            </span>
                                            <span
                                                className={`text-base transition-colors ${
                                                    isPopular || idx < 2
                                                        ? "text-on-surface group-hover/feature:text-primary"
                                                        : "text-on-surface-variant group-hover/feature:text-on-surface"
                                                }`}
                                            >
                                                {displayFeature}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>

                        {isCurrent && current ? (
                            <div className="space-y-3">
                                <p className="text-sm text-center text-on-surface-variant">{current.statusText}</p>
                                <Link
                                    href={MANAGE_HREF}
                                    className="block text-center w-full py-4 rounded-xl font-bold uppercase tracking-widest transition-colors bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                                >
                                    Zarządzaj subskrypcją
                                </Link>
                            </div>
                        ) : current?.blocksCheckout ? (
                            <Link
                                href={MANAGE_HREF}
                                className="block text-center w-full py-4 rounded-xl font-bold uppercase tracking-widest transition-colors border-2 border-outline-variant text-on-surface hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                Zmień plan
                            </Link>
                        ) : !plan.checkoutAvailable ? (
                            <p className="block text-center w-full py-4 font-bold uppercase tracking-widest border-2 border-outline-variant/40 text-on-surface-variant">
                                Sprzedaż online wkrótce
                            </p>
                        ) : (
                        <Link
                            href={getCheckoutUrl(plan.id)}
                            className={`block text-center cursor-pointer w-full py-4 font-bold uppercase tracking-widest transition-all active:scale-95 ${isPopular
                                    ? "bg-primary text-on-primary hover:bg-primary-hover active:scale-[0.98] shadow-[0_10px_20px_rgba(233,193,118,0.2)]"
                                    : "bg-transparent border-2 border-outline-variant text-on-surface hover:border-primary hover:text-primary"
                                }`}
                        >
                            Wybierz {plan.name}
                        </Link>
                        )}
                    </motion.div>
                );
            })}
        </div>
    );
}
