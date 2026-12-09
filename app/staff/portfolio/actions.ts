"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertStaffOrAdmin } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { deletePortfolioImage, uploadPortfolioImage } from "@/lib/storage/portfolio-images";

export interface MyPortfolioItem {
    id: string;
    imageUrl: string;
    status: "DRAFT" | "PUBLISHED";
    createdAt: string;
}

const MAX_DRAFTS = 30;

async function requireBarber(): Promise<{ userId: string; barberId: string } | { error: string }> {
    const user = await assertStaffOrAdmin();
    if (!user.barber?.id) return { error: "Portfolio jest dostępne dla kont z profilem barbera." };
    return { userId: user.id, barberId: user.barber.id };
}

/** Zdjęcia portfolio zalogowanego barbera (szkice i opublikowane). */
export async function getMyPortfolio(): Promise<{ items: MyPortfolioItem[]; error?: string }> {
    const me = await requireBarber();
    if ("error" in me) return { items: [], error: me.error };
    const rows = await prisma.portfolioItem.findMany({
        where: { barberId: me.barberId },
        select: { id: true, imageUrl: true, status: true, createdAt: true },
        orderBy: { createdAt: "desc" },
    });
    return { items: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })) };
}

/**
 * Wgranie zdjęcia (aparat albo plik) jako SZKIC z barberId zalogowanego barbera.
 * Publikuje administrator w CMS; barber widzi status przy zdjęciu.
 */
export async function uploadPortfolioPhotoAction(formData: FormData): Promise<{ success?: boolean; error?: string; item?: MyPortfolioItem }> {
    const me = await requireBarber();
    if ("error" in me) return { error: me.error };
    const file = formData.get("photo");
    if (!file || !(file instanceof File) || file.size === 0) return { error: "Wybierz zdjęcie." };

    const drafts = await prisma.portfolioItem.count({ where: { barberId: me.barberId, status: "DRAFT" } });
    if (drafts >= MAX_DRAFTS) return { error: `Masz już ${MAX_DRAFTS} zdjęć czekających na publikację. Poczekaj na decyzję salonu.` };

    const upload = await uploadPortfolioImage({
        fileBuffer: Buffer.from(await file.arrayBuffer()),
        originalFileName: file.name,
        contentType: file.type,
        barberId: me.barberId,
    });
    if (!upload.success || !upload.url) return { error: upload.error || "Nie udało się zapisać zdjęcia." };

    const row = await prisma.portfolioItem.create({
        data: { barberId: me.barberId, imageUrl: upload.url, status: "DRAFT", uploadedById: me.userId },
        select: { id: true, imageUrl: true, status: true, createdAt: true },
    });
    await recordAuditLog({ userId: me.userId, action: "PORTFOLIO_UPLOADED", entity: "PortfolioItem", entityId: row.id, newValues: { barberId: me.barberId, status: "DRAFT" } });
    revalidatePath("/staff/portfolio");
    revalidatePath("/admin/portfolio");
    return { success: true, item: { ...row, createdAt: row.createdAt.toISOString() } };
}

/** Barber usuwa własne zdjęcie (szkic albo opublikowane – znika też z /portfolio). */
export async function deleteMyPortfolioItemAction(id: string): Promise<{ success?: boolean; error?: string }> {
    const me = await requireBarber();
    if ("error" in me) return { error: me.error };
    const item = await prisma.portfolioItem.findUnique({ where: { id }, select: { barberId: true, imageUrl: true, status: true } });
    if (!item || item.barberId !== me.barberId) return { error: "Nie znaleziono zdjęcia." };

    await prisma.portfolioItem.delete({ where: { id } });
    await deletePortfolioImage(item.imageUrl).catch(() => false);
    await recordAuditLog({ userId: me.userId, action: "PORTFOLIO_DELETED", entity: "PortfolioItem", entityId: id, oldValues: { status: item.status } });
    revalidatePath("/staff/portfolio");
    revalidatePath("/admin/portfolio");
    if (item.status === "PUBLISHED") revalidatePath("/portfolio");
    return { success: true };
}
