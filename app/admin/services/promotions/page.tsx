import { getAdminServices } from "../actions";
import { getAdminPromotions } from "./actions";
import { getMembershipPromotionsAction } from "./membership-actions";
import PromotionsClient from "./PromotionsClient";
import { requirePagePermission } from "@/lib/auth/permissions";

export const metadata = {
    title: "Promocje i Rabaty",
    description: "Rabaty na usługi i Klub VIP.",
};

/**
 * Podstrona silnika promocji w panelu administratora.
 */
export default async function AdminPromotionsPage() {
    await requirePagePermission("MANAGE_SERVICES", "/admin/services/promotions");
    const [promotions, services, vip] = await Promise.all([getAdminPromotions(), getAdminServices(), getMembershipPromotionsAction()]);

    return <PromotionsClient initialPromotions={promotions} services={services} vipPromotions={vip.promotions} vipPlans={vip.plans} />;
}
