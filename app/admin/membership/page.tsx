import { getAdminMembershipPlans, getSubscribersAction, getVipPopularThresholdAction, getVipServicesAction } from "./actions";
import MembershipAdminClient from "./MembershipAdminClient";
import { requirePagePermission } from "@/lib/auth/permissions";

export const metadata = {
    title: "Klub VIP",
    description: "Członkowie Klubu VIP i ustawienia pakietów.",
};

/** /admin/membership – subskrybenci (widok główny), usługi w pakiecie i ustawienia pakietów. */
export default async function AdminMembershipPage() {
    await requirePagePermission("MANAGE_SERVICES", "/admin/membership");
    const [plans, subscribers, vipServices, popularThreshold] = await Promise.all([
        getAdminMembershipPlans(),
        getSubscribersAction(),
        getVipServicesAction(),
        getVipPopularThresholdAction(),
    ]);
    return <MembershipAdminClient initialPlans={plans} subscribers={subscribers} vipServices={vipServices} popularThreshold={popularThreshold} />;
}
