import { redirect } from "next/navigation";
import { getAdminDashboardData } from "./actions";
import { assertStaffOrAdmin } from "@/lib/auth/permissions";
import { hasPermission } from "@/lib/auth/has-permission";
import { getFilteredNavItems } from "@/lib/admin/nav";
import { getFrontDeskCashDrawerAction } from "./calendar/cash-drawer-actions";
import AdminDashboardClient from "./_components/AdminDashboardClient";

export const dynamic = "force-dynamic";

export const metadata = {
    title: "Pulpit",
    description: "Tablica operacyjna salonu Fresh Cut: dzisiejsze wizyty, rozliczenia, dostępność barberów i kasetka.",
};

/**
 * /admin – tablica "Dziś" dla osób z VIEW_SALON_CALENDAR (pozostali trafiają do pierwszej dostępnej sekcji panelu).
 * Kasetka ładowana tylko dla osób z MANAGE_APPOINTMENTS (recepcja / admin).
 */
export default async function AdminDashboardPage() {
    const user = await assertStaffOrAdmin();
    if (!hasPermission(user, "VIEW_SALON_CALENDAR")) {
        const first = getFilteredNavItems({ user, isBarber: Boolean(user.barber) }).find((i) => i.href !== "/admin");
        redirect(first?.href ?? "/staff");
    }
    const initialData = await getAdminDashboardData({ range: "today" });
    const initialCashDrawer = initialData.permissions.canManageAppointments
        ? await getFrontDeskCashDrawerAction().catch(() => null)
        : null;

    return <AdminDashboardClient initialData={initialData} initialCashDrawer={initialCashDrawer} />;
}
