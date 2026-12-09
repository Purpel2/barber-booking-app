import { getCmsOverviewData } from "./actions";
import { redirect } from "next/navigation";
import CmsClient, { type CmsTab } from "./CmsClient";
import { requirePagePermission } from "@/lib/auth/permissions";

export const metadata = {
    title: "Zarządzanie CMS i Treściami",
    description: "Moderacja opinii klientów i FAQ.",
};

/**
 * Opinie i FAQ (/admin/cms?tab=reviews|templates|faq): moderacja opinii, formułki odpowiedzi i edytor FAQ.
 */
export default async function AdminCmsPage(props: { searchParams: Promise<{ tab?: string }> }) {
    await requirePagePermission("MANAGE_COMMUNICATIONS", "/admin/cms");
    const sp = await props.searchParams;
    if (sp.tab === "portfolio") redirect("/admin/portfolio");
    const data = await getCmsOverviewData();
    const initialTab: CmsTab = sp.tab === "faq" || sp.tab === "templates" ? sp.tab : "reviews";
    return <CmsClient initialData={data} initialTab={initialTab} />;
}
