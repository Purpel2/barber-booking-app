import { getAdminDashboardData } from "./actions";
import { getFrontDeskCashDrawerAction } from "./calendar/cash-drawer-actions";
import AdminDashboardClient from "./_components/AdminDashboardClient";

export const dynamic = "force-dynamic";

export const metadata = {
    title: "Pulpit",
    description: "Tablica operacyjna salonu Fresh Cut: dzisiejsze wizyty, rozliczenia, dostępność barberów i kasetka.",
};

/**
 * /admin – tablica "Dziś". Kasetka ładowana tylko dla osób z MANAGE_APPOINTMENTS (recepcja / admin).
 */
export default async function AdminDashboardPage() {
    const initialData = await getAdminDashboardData({ range: "today" });
    const initialCashDrawer = initialData.permissions.canManageAppointments
        ? await getFrontDeskCashDrawerAction().catch(() => null)
        : null;

    return <AdminDashboardClient initialData={initialData} initialCashDrawer={initialCashDrawer} />;
}
