import { BrandName } from "@/lib/ui/BrandMark";
import { getActiveMembershipPromos } from "@/lib/membership/promotions";
import { bestPromoForPlan, promoLabel } from "@/lib/membership/promo-shared";
import Newsletter from '@/app/components/newsletter';
import Image from 'next/image';
import { createClient } from '@/utils/supabase/server';
import { prisma } from '@/lib/prisma';
import { getPopularPlanId } from '@/lib/membership/popular-plan-data';
import MembershipPlans from './MembershipPlans';
import { blocksNewCheckout, getCurrentVipMembership, vipStatusText } from "@/lib/membership/current";
import Link from "next/link";
import { BTN_BASE, BTN_SIZE } from "@/lib/ui/buttons";

const EXPIRES_FORMAT = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw" });

export const metadata = { title: "Klub VIP", description: "Stała opłata miesięczna i wizyty w cenie pakietu." };

export const revalidate = 86400;

/**
 * Strona Klubu VIP: plany z ceną Stripe i trwającymi promocjami na pierwszy miesiąc.
 * Zalogowany klient z planem widzi swój plan z przyciskiem zarządzania subskrypcją; pozostali przechodzą do płatności
 * albo, niezalogowani, do logowania.
 */
export default async function MembershipPage() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const [plans, promos, membership, popularPlanId] = await Promise.all([
        prisma.membershipPlan.findMany({
            where: { isActive: true },
            orderBy: { price: 'asc' }
        }),
        getActiveMembershipPromos(),
        user ? getCurrentVipMembership(user.id) : Promise.resolve(null),
        getPopularPlanId().catch(() => null),
    ]);

    const current = membership
        ? {
              planId: membership.planId,
              planName: membership.planName,
              statusText: vipStatusText(membership, EXPIRES_FORMAT.format(membership.expiresAt)),
              blocksCheckout: blocksNewCheckout(membership),
          }
        : null;
    const currentPlanListed = Boolean(current && plans.some((p) => p.id === current.planId));

    return (
        <div className="bg-background text-on-surface font-body min-h-screen w-full overflow-x-hidden selection:bg-primary selection:text-on-primary">

            <section className="pt-8 sm:pt-10 md:pt-12 pb-14 px-8 lg:px-20 max-w-350 mx-auto">
                <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-8">

                    <div>
                        <span className="font-label text-xs sm:text-sm uppercase tracking-widest text-primary mb-2 block font-bold">
                            Subskrypcja
                        </span>
                        <h1 className="font-headline text-4xl sm:text-5xl md:text-[80px] font-black uppercase tracking-tighter leading-[0.85] text-on-surface">
                            SALON<br /> <BrandName />
                        </h1>
                    </div>

                    <div className="max-w-md lg:pb-2">
                        <p className="font-body text-lg text-on-surface-variant leading-relaxed">
                            Jeśli przychodzisz regularnie, pakiet wychodzi taniej niż pojedyncze wizyty. Płacisz raz w miesiącu, a wizyty z pakietu rezerwujesz online jak zwykle.
                        </p>
                    </div>

                </div>
            </section>

            <section className="px-8 lg:px-20 max-w-350 mx-auto mb-12">
                {current && !currentPlanListed && (
                    <div className="mb-10 p-5 sm:p-6 rounded-2xl border border-primary/40 bg-primary/8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="min-w-0">
                            <p className="font-headline text-lg font-black uppercase tracking-tight">Twój plan: {current.planName}</p>
                            <p className="text-sm text-on-surface-variant">{current.statusText}</p>
                        </div>
                        <Link href="/profile/billing" className={`${BTN_BASE} ${BTN_SIZE.md} rounded-xl bg-primary text-on-primary font-bold hover:bg-primary-hover active:scale-[0.98] shrink-0`}>
                            Zarządzaj subskrypcją
                        </Link>
                    </div>
                )}
                <MembershipPlans
                    plans={plans.map((p) => ({
                        id: p.id,
                        name: p.name,
                        price: p.price,
                        interval: p.interval,
                        isPopular: p.id === popularPlanId,
                        features: p.features,
                        checkoutAvailable: Boolean(p.stripePriceId),
                        promo: (() => {
                            const best = p.stripePriceId ? bestPromoForPlan(p.id, p.price, promos) : null;
                            return best ? { name: best.promo.name, label: promoLabel(best.item), firstMonthPrice: best.firstMonth } : null;
                        })(),
                    }))}
                    isLoggedIn={!!user}
                    current={current}
                />
            </section>

            <section className="px-8 lg:px-20 max-w-350 mx-auto py-24 border-t border-outline-variant/10">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-20 items-center">

                    <div className="order-2 lg:order-1">
                        <h2 className="font-headline text-4xl sm:text-5xl md:text-7xl font-black uppercase tracking-tighter leading-[0.85] mb-8">
                            CO DAJE<br />
                            <span className="text-primary">KLUB VIP?</span>
                        </h2>
                        <p className="font-body text-on-surface-variant text-lg mb-12 max-w-lg leading-relaxed">
                            Stała, niższa cena za wizyty, które i tak robisz co miesiąc. Liczbę wizyt w cenie znajdziesz przy każdym planie powyżej.
                        </p>

                        <div className="flex flex-col gap-10">
                            <div className="flex items-start gap-6">
                                <div className="w-14 h-14 shrink-0 rounded-full border border-primary/30 flex items-center justify-center text-primary font-black text-2xl">
                                    1
                                </div>
                                <div>
                                    <h3 className="font-bold text-2xl uppercase tracking-tight mb-2">Poprawki w połowie miesiąca</h3>
                                    <p className="text-base text-on-surface-variant leading-relaxed">W planach z odświeżeniem wpadasz na krótką poprawkę karku i boków, więc fryzura trzyma kształt do następnego strzyżenia.</p>
                                </div>
                            </div>
                            <div className="flex items-start gap-6">
                                <div className="w-14 h-14 shrink-0 rounded-full border border-primary/30 flex items-center justify-center text-primary font-black text-2xl">
                                    2
                                </div>
                                <div>
                                    <h3 className="font-bold text-2xl uppercase tracking-tight mb-2">Bez płacenia przy kasie</h3>
                                    <p className="text-base text-on-surface-variant leading-relaxed">Opłata pobiera się automatycznie raz w miesiącu. Za wizyty z pakietu nie płacisz w salonie, a dodatkowe usługi rozliczasz jak zwykle. Plan anulujesz w każdej chwili w swoim koncie.</p>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="order-1 lg:order-2 grid grid-cols-2 gap-6">
                        <div className="relative aspect-4/5 bg-surface-container-highest rounded-xl overflow-hidden mt-12 shadow-2xl">
                            <Image
                                fill
                                sizes="(max-width: 768px) 50vw, 30vw"
                                className="object-cover grayscale brightness-75 hover:grayscale-0 transition-all duration-500"
                                src="/images/membership/membership1.webp"
                                alt="Kosmetyki barberskie na półce"
                            />
                        </div>
                        <div className="relative aspect-4/5 bg-surface-container-highest rounded-xl overflow-hidden shadow-2xl">
                            <Image
                                fill
                                sizes="(max-width: 768px) 50vw, 30vw"
                                className="object-cover grayscale brightness-75 hover:grayscale-0 transition-all duration-500"
                                src="/images/membership/membership2.webp"
                                alt="Detal strzyżenia i wykończenia"
                            />
                        </div>
                    </div>

                </div>
            </section>

            <Newsletter />
        </div>
    );
}
