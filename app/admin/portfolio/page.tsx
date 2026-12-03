import { PageHeader } from "@/app/admin/_kit/ui";
import { requirePagePermission } from "@/lib/auth/permissions";
import { getAdminPortfolio } from "@/app/admin/cms/portfolio-actions";
import { PortfolioPanel } from "@/app/admin/cms/_components/PortfolioPanel";

export const metadata = {
    title: "Portfolio",
    description: "Zdjęcia prac barberów: publikacja na stronie salonu.",
};

/** Strona zarządzania portfolio salonu w panelu. */
export default async function AdminPortfolioPage() {
    await requirePagePermission("MANAGE_COMMUNICATIONS", "/admin/portfolio");
    const items = await getAdminPortfolio();
    const drafts = items.filter((p) => p.status === "DRAFT").length;
    return (
        <div className="flex flex-col gap-6 w-full min-w-0">
            <PageHeader
                title="Portfolio"
                subtitle={drafts > 0 ? `${drafts} zdjęć od barberów czeka na publikację` : "Zdjęcia prac barberów na stronie salonu"}
            />
            <PortfolioPanel initialItems={items} />
        </div>
    );
}
