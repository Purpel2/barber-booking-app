import {
    getFinancialOverviewReport,
    getCashDrawerStatus,
    getCashShiftHistory,
    getBarberCommissionsReport,
    getRetentionMetricsAction,
} from "./actions";
import ReportsClient, { type ReportsTab } from "./ReportsClient";
import { requirePagePermission } from "@/lib/auth/permissions";

const TABS: ReportsTab[] = ["overview", "analytics", "cash-drawer", "commissions"];

export const metadata = {
    title: "Raporty",
    description: "Obroty, retencja, prowizje i zestawienia wypłat, dziennik kasetki.",
};

/**
 * Podstrona raportów finansowych, rozliczeń kasetki kasowej i prowizji w panelu administratora.
 */
export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
    await requirePagePermission("VIEW_FINANCES", "/admin/reports");
    const { tab } = await searchParams;
    const initialTab = TABS.find((t) => t === tab) ?? "overview";
    const [overview, cashDrawer, cashHistory, commissions, retention] = await Promise.all([
        getFinancialOverviewReport({ preset: "month" }),
        getCashDrawerStatus(),
        getCashShiftHistory(20),
        getBarberCommissionsReport({ preset: "month" }),
        getRetentionMetricsAction({ preset: "month" }),
    ]);

    return (
        <ReportsClient
            initialTab={initialTab}
            initialOverview={overview}
            initialCashDrawer={cashDrawer}
            initialCashHistory={cashHistory}
            initialCommissions={commissions}
            initialRetention={retention}
        />
    );
}
