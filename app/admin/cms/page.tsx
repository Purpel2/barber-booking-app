import { getCmsOverviewData } from "./actions";
import { redirect } from "next/navigation";
import CmsClient from "./CmsClient";
import { requirePagePermission } from "@/lib/auth/permissions";

export const metadata = {
    title: "Zarządzanie CMS i Treściami",
    description: "Moderacja opinii klientów i FAQ.",
};

/**
 * Podstrona CMS: moderacja recenzji, edytor FAQ oraz skrzynka zapytań kontaktowych.
 */
export default async function AdminCmsPage(props: { searchParams: Promise<{ tab?: string }> }) {
    await requirePagePermission("MANAGE_COMMUNICATIONS", "/admin/cms");
    const sp = await props.searchParams;
    if (sp.tab === "portfolio") redirect("/admin/portfolio");
    const data = await getCmsOverviewData();
    const initialTab = sp.tab === "faq" ? "faq" : "reviews";
    return <CmsClient initialData={data} initialTab={initialTab} />;
}
