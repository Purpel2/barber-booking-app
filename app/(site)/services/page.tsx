import { createClient } from "@/utils/supabase/server";
import { prisma } from "@/lib/prisma";
import Newsletter from "@/app/components/newsletter";
import ServicesView, { ServiceItem } from "./services-view";
import { calculateServicePrice, getActiveServicePromotions } from "@/lib/promotions";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";
import { getSubscriptionBenefitBalance } from "@/lib/membership/subscription-benefits";
import { vipCoverageForService } from "@/lib/membership/vip-benefit";

export const metadata = { title: "Cennik", description: "Ceny i czas trwania strzyżenia, brody, golenia i pakietów." };


export const revalidate = 3600;

/**
 * Cennik usług: pobiera usługi, telefon salonu i saldo pakietu VIP zalogowanego klienta i przekazuje je do ServicesView.
 */
export default async function ServicesPage() {
    const supabase = await createClient();
    const { data: { user: authUser } } = await supabase.auth.getUser();
    const isLoggedIn = Boolean(authUser);

    const [rawServices, activePromos, salon, balance] = await Promise.all([
        prisma.service.findMany({
            where: { isActive: true },
            orderBy: [
                { category: "asc" },
                { price: "desc" },
            ],
        }),
        getActiveServicePromotions(),
        getPublicSalonProfile().catch(() => null),
        authUser ? getSubscriptionBenefitBalance(authUser.id).catch(() => null) : Promise.resolve(null),
    ]);
    const vip =
        balance?.hasActiveSubscription && balance.planName && balance.expiresAt
            ? {
                  planName: balance.planName,
                  fullRemaining: balance.fullServicesRemaining,
                  refreshRemaining: balance.refreshServicesRemaining,
                  refreshTotal: balance.refreshServicesTotal,
                  until: balance.expiresAt.toISOString(),
              }
            : null;

    const services: ServiceItem[] = rawServices.map((service) => {
        const basePrice = Number(service.price);
        const promoCalc = calculateServicePrice(
            { id: service.id, category: service.category, price: basePrice },
            activePromos
        );

        return {
            id: service.id,
            name: service.name,
            category: service.category as ServiceItem["category"],
            description: service.description,
            price: basePrice,
            discountedPrice: promoCalc.discountedPrice,
            promoBadge: promoCalc.promoBadge,
            offPeakOffers: promoCalc.offPeakOffers ?? [],
            duration: service.duration,
            imageUrl: service.imageUrl,
            onlineBookable: service.isOnlineBookable,
            vipBenefit: vip && balance
                ? vipCoverageForService(service, { fullServicesRemaining: balance.fullServicesRemaining, refreshServicesRemaining: balance.refreshServicesRemaining })
                : null,
        };
    });

    return (
        <div className="bg-background text-on-surface font-body selection:bg-primary selection:text-on-primary min-h-screen">
            <div className="pt-8 sm:pt-10 md:pt-12 pb-20 px-6 md:px-8 max-w-7xl mx-auto">
                <header className="mb-10 flex flex-col md:flex-row justify-between items-start md:items-end gap-6 border-b border-outline-variant/10 pb-8">
                    <div className="max-w-2xl">
                        <span className="font-label text-xs tracking-[0.25em] uppercase text-primary mb-3 block font-bold">
                            USŁUGI I CENY
                        </span>
                        <h1 className="font-headline text-5xl sm:text-6xl md:text-7xl font-black tracking-tight text-on-surface leading-[0.95]">
                            CEN<span className="text-primary">NIK</span>
                        </h1>
                    </div>
                    <div className="max-w-md md:text-right">
                        <p className="font-body text-base text-on-surface-variant leading-relaxed">
                            Ceny i czas trwania każdej usługi. Kliknij usługę, żeby od razu wybrać termin.
                        </p>
                    </div>
                </header>

                <ServicesView services={services} isLoggedIn={isLoggedIn} salonPhone={salon?.phone ?? null} vip={vip} />
            </div>

            <Newsletter />
        </div>
    );
}