"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { notifyStaffUser } from "@/lib/staff/notify-staff";
import { deletePortfolioImage } from "@/lib/storage/portfolio-images";

export interface AdminPortfolioItem {
    id: string;
    imageUrl: string;
    status: "DRAFT" | "PUBLISHED";
    createdAt: string;
    barber: { id: string; name: string; imageUrl: string | null };
}

/** Zdjęcia portfolio do moderacji: szkice od barberów i opublikowane. */
export async function getAdminPortfolio(): Promise<AdminPortfolioItem[]> {
    await assertPermission("MANAGE_COMMUNICATIONS");
    const rows = await prisma.portfolioItem.findMany({
        select: { id: true, imageUrl: true, status: true, createdAt: true, barber: { select: { id: true, name: true, imageUrl: true } } },
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        take: 300,
    });
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}

const revalidateAll = () => {
    revalidatePath("/admin/portfolio");
    revalidatePath("/portfolio");
    revalidatePath("/staff/portfolio");
};

/** Publikacja / wycofanie z publikacji. Publikacja powiadamia barbera (wg jego ustawień). */
export async function setPortfolioStatusAction(id: string, status: "DRAFT" | "PUBLISHED"): Promise<{ success?: boolean; error?: string }> {
    const admin = await assertPermission("MANAGE_COMMUNICATIONS");
    if (status !== "DRAFT" && status !== "PUBLISHED") return { error: "Nieprawidłowy status." };
    const item = await prisma.portfolioItem.findUnique({ where: { id }, select: { status: true, barber: { select: { userId: true } } } });
    if (!item) return { error: "Nie znaleziono zdjęcia." };
    if (item.status === status) return { success: true };

    await prisma.portfolioItem.update({ where: { id }, data: { status } });
    await recordAuditLog({
        userId: admin.id,
        action: status === "PUBLISHED" ? "PORTFOLIO_PUBLISHED" : "PORTFOLIO_UNPUBLISHED",
        entity: "PortfolioItem",
        entityId: id,
        oldValues: { status: item.status },
        newValues: { status },
    });
    if (status === "PUBLISHED" && item.barber.userId && item.barber.userId !== admin.id) {
        await notifyStaffUser({
            userId: item.barber.userId,
            category: "PORTFOLIO",
            title: "Zdjęcie opublikowane",
            message: "Twoje zdjęcie jest już w portfolio salonu.",
            linkUrl: "/staff/portfolio",
        });
    }
    revalidateAll();
    return { success: true };
}

/** Usunięcie zdjęcia (np. odrzucenie szkicu) — z opcjonalnym powodem wysłanym barberowi. */
export async function deletePortfolioItemAction(id: string, reason?: string): Promise<{ success?: boolean; error?: string }> {
    const admin = await assertPermission("MANAGE_COMMUNICATIONS");
    const item = await prisma.portfolioItem.findUnique({ where: { id }, select: { status: true, imageUrl: true, barber: { select: { userId: true } } } });
    if (!item) return { error: "Nie znaleziono zdjęcia." };

    await prisma.portfolioItem.delete({ where: { id } });
    await deletePortfolioImage(item.imageUrl).catch(() => false);
    const why = reason?.trim().slice(0, 300) || null;
    await recordAuditLog({ userId: admin.id, action: "PORTFOLIO_DELETED", entity: "PortfolioItem", entityId: id, oldValues: { status: item.status }, newValues: { reason: why } });
    if (item.status === "DRAFT" && item.barber.userId && item.barber.userId !== admin.id) {
        await notifyStaffUser({
            userId: item.barber.userId,
            category: "PORTFOLIO",
            title: "Zdjęcie nie zostało opublikowane",
            message: why ? `Powód: ${why}` : "Salon nie opublikował Twojego zdjęcia.",
            linkUrl: "/staff/portfolio",
        });
    }
    revalidateAll();
    return { success: true };
}
