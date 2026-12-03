/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        user: { findUnique: vi.fn(), update: vi.fn() },
        notification: { create: vi.fn(), createMany: vi.fn() },
        notificationDeliveryLog: { create: vi.fn() },
        reservation: { findUnique: vi.fn() },
        portfolioItem: { findMany: vi.fn(), count: vi.fn(), create: vi.fn(), findUnique: vi.fn(), delete: vi.fn(), update: vi.fn() },
    };
    return {
        db,
        sendEmail: vi.fn(),
        staffUser: { current: { id: "u_barber", role: "STAFF", barber: { id: "b1" } } as any },
        upload: vi.fn(),
        removeFile: vi.fn(),
        audit: vi.fn(),
    };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/notifications/email-dispatcher", () => ({ sendEmail: h.sendEmail }));
vi.mock("@/lib/settings/public-settings", () => ({ getPublicSalonProfile: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/auth/permissions", () => ({
    assertStaffOrAdmin: vi.fn(async () => h.staffUser.current),
    assertPermission: vi.fn(async () => ({ id: "admin1", role: "ADMIN" })),
}));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: h.audit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/storage/portfolio-images", () => ({ uploadPortfolioImage: h.upload, deletePortfolioImage: h.removeFile }));
vi.mock("@/app/(site)/profile/actions", () => ({ uploadMyAvatarAction: vi.fn() }));

import { deleteMyPortfolioItemAction, uploadPortfolioPhotoAction } from "@/app/staff/portfolio/actions";
import { deletePortfolioItemAction, setPortfolioStatusAction } from "@/app/admin/cms/portfolio-actions";

beforeEach(() => {
    vi.clearAllMocks();
    h.staffUser.current = { id: "u_barber", role: "STAFF", barber: { id: "b1" } };
    h.sendEmail.mockResolvedValue({ success: true, provider: "MOCK", messageId: "m1" });
    h.removeFile.mockResolvedValue(true);
});

describe("Portfolio barbera", () => {
    const photo = () => {
        const fd = new FormData();
        fd.append("photo", new File([new Uint8Array([1, 2, 3])], "a.webp", { type: "image/webp" }));
        return fd;
    };
    it("barber wgrywa zdjęcie jako SZKIC z własnym barberId", async () => {
        h.db.portfolioItem.count.mockResolvedValue(0);
        h.upload.mockResolvedValue({ success: true, url: "/uploads/portfolio/barber-b1/a.webp" });
        h.db.portfolioItem.create.mockResolvedValue({ id: "p1", imageUrl: "/uploads/portfolio/barber-b1/a.webp", status: "DRAFT", createdAt: new Date("2026-11-26T10:00:00Z") });
        const res = await uploadPortfolioPhotoAction(photo());
        expect(res.success).toBe(true);
        expect(h.db.portfolioItem.create).toHaveBeenCalledWith(expect.objectContaining({ data: { barberId: "b1", imageUrl: "/uploads/portfolio/barber-b1/a.webp", status: "DRAFT", uploadedById: "u_barber" } }));
        expect(h.upload).toHaveBeenCalledWith(expect.objectContaining({ barberId: "b1", contentType: "image/webp" }));
    });
    it("konto bez profilu barbera i limit szkiców", async () => {
        h.staffUser.current = { id: "u_rec", role: "STAFF", barber: null };
        expect((await uploadPortfolioPhotoAction(photo())).error).toMatch(/profilem barbera/);
        h.staffUser.current = { id: "u_barber", role: "STAFF", barber: { id: "b1" } };
        h.db.portfolioItem.count.mockResolvedValue(30);
        expect((await uploadPortfolioPhotoAction(photo())).error).toMatch(/30 zdjęć/);
        expect(h.upload).not.toHaveBeenCalled();
    });
    it("barber nie usunie cudzego zdjęcia", async () => {
        h.db.portfolioItem.findUnique.mockResolvedValue({ barberId: "b2", imageUrl: "x", status: "PUBLISHED" });
        expect((await deleteMyPortfolioItemAction("p9")).error).toBe("Nie znaleziono zdjęcia.");
        expect(h.db.portfolioItem.delete).not.toHaveBeenCalled();
    });
    it("publikacja w CMS powiadamia barbera; odrzucenie szkicu z powodem", async () => {
        h.db.portfolioItem.findUnique.mockResolvedValueOnce({ status: "DRAFT", barber: { userId: "u_barber" } });
        h.db.user.findUnique.mockResolvedValue({ email: null, isArchived: false, staffSettings: null });
        expect(await setPortfolioStatusAction("p1", "PUBLISHED")).toEqual({ success: true });
        expect(h.db.portfolioItem.update).toHaveBeenCalledWith({ where: { id: "p1" }, data: { status: "PUBLISHED" } });
        expect(h.db.notification.create).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: "u_barber", title: "Zdjęcie opublikowane" }) });

        h.db.portfolioItem.findUnique.mockResolvedValueOnce({ status: "DRAFT", imageUrl: "/uploads/portfolio/barber-b1/a.webp", barber: { userId: "u_barber" } });
        expect(await deletePortfolioItemAction("p2", "  Nieostre  ")).toEqual({ success: true });
        expect(h.removeFile).toHaveBeenCalledWith("/uploads/portfolio/barber-b1/a.webp");
        expect(h.db.notification.create).toHaveBeenLastCalledWith({ data: expect.objectContaining({ message: "Powód: Nieostre" }) });
    });
});
