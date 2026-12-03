import { describe, it, expect, vi, beforeEach } from "vitest";
import { createPromotion, getAdminPromotions } from "@/app/admin/services/promotions/actions";
import { prisma } from "@/lib/prisma";
import * as permissions from "@/lib/auth/permissions";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        promotion: { findMany: vi.fn(), create: vi.fn() },
        reservationService: { groupBy: vi.fn() },
        user: { findMany: vi.fn() },
        notification: { createMany: vi.fn() },
        auditLog: { create: vi.fn() },
    },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: vi.fn() }));

const input = { name: "Poranki", discountType: "PERCENTAGE" as const, discountValue: 20, startDate: "2026-12-01", endDate: "2026-12-14" };

describe("Promocje obejmują wyłącznie usługi", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(permissions, "assertPermission").mockResolvedValue({ id: "admin-1", role: "ADMIN" } as never);
        vi.mocked(prisma.reservationService.groupBy).mockResolvedValue([] as never);
    });

    it("odrzuca promocję na kosmetyki bez zapisu w bazie", async () => {
        for (const targetType of ["ALL_PRODUCTS", "PRODUCT_CATEGORY", "SPECIFIC_PRODUCT"] as const) {
            const res = await createPromotion({ ...input, targetType, targetId: "x" });
            expect(res.error).toBe("Promocje obejmują wyłącznie usługi.");
        }
        expect(prisma.promotion.create).not.toHaveBeenCalled();
    });

    it("tworzy promocję usług", async () => {
        vi.mocked(prisma.promotion.create).mockResolvedValue({ id: "promo-1" } as never);
        const res = await createPromotion({ ...input, targetType: "ALL_SERVICES" });
        expect(res).toEqual({ success: true, promotionId: "promo-1" });
    });

    it("lista pomija promocje kosmetyków", async () => {
        vi.mocked(prisma.promotion.findMany).mockResolvedValue([] as never);
        await getAdminPromotions();
        expect(prisma.promotion.findMany).toHaveBeenCalledWith(
            expect.objectContaining({ where: { targetType: { in: ["ALL_SERVICES", "CATEGORY", "SPECIFIC_SERVICE", "ITEMS"] } } })
        );
    });
});
