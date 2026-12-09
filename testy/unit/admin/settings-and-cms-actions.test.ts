import { describe, it, expect, vi, beforeEach } from "vitest";
import { updateSalonSettings } from "@/app/admin/settings/actions";
import { bulkApproveReviews, reorderFaqItem } from "@/app/admin/cms/actions";
import { prisma } from "@/lib/prisma";
import * as permissionsModule from "@/lib/auth/permissions";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        salonSettings: {
            findUnique: vi.fn(),
            upsert: vi.fn(),
        },
        review: {
            findMany: vi.fn().mockResolvedValue([]),
            updateMany: vi.fn(),
        },
        publicFaqItem: {
            update: vi.fn(),
        },
    },
}));

vi.mock("@/lib/auth/permissions", () => ({
    assertPermission: vi.fn(),
    getCurrentAuthUser: vi.fn(),
    hasPermission: vi.fn(),
}));

vi.mock("@/lib/admin/audit-logger", () => ({
    recordAuditLog: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

describe("Ustawienia salonu i akcje CMS", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("updateSalonSettings aktualizuje tylko przekazane pola danej sekcji bez nadpisywania reszty", async () => {
        vi.mocked(permissionsModule.assertPermission).mockResolvedValue({ id: "admin-1" } as never);
        vi.mocked(prisma.salonSettings.upsert).mockResolvedValue({
            id: "default",
            companyName: "Fresh Cut Barbershop VIP",
            updatedAt: new Date(),
        } as never);

        const result = await updateSalonSettings({
            companyName: "Fresh Cut Barbershop VIP",
        });

        expect(result).toBeDefined();
        expect(prisma.salonSettings.upsert).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: "default" },
                update: expect.objectContaining({
                    companyName: "Fresh Cut Barbershop VIP",
                }),
            })
        );
    });

    it("bulkApproveReviews zatwierdza masowo listę identyfikatorów opinii", async () => {
        vi.mocked(permissionsModule.assertPermission).mockResolvedValue({ id: "admin-1" } as never);
        vi.mocked(prisma.review.updateMany).mockResolvedValue({ count: 3 });

        const result = await bulkApproveReviews(["rev-1", "rev-2", "rev-3"], true);

        expect(result.success).toBe(true);
        expect(result.count).toBe(3);
        expect(prisma.review.updateMany).toHaveBeenCalledWith({
            where: { id: { in: ["rev-1", "rev-2", "rev-3"] } },
            data: { isApproved: true },
        });
    });

    it("reorderFaqItem aktualizuje kolejność pytania w bazie FAQ", async () => {
        vi.mocked(permissionsModule.assertPermission).mockResolvedValue({ id: "admin-1" } as never);
        vi.mocked(prisma.publicFaqItem.update).mockResolvedValue({
            id: "faq-1",
            order: 5,
        } as never);

        const result = await reorderFaqItem("faq-1", 5);

        expect(result.success).toBe(true);
        expect(prisma.publicFaqItem.update).toHaveBeenCalledWith({
            where: { id: "faq-1" },
            data: { order: 5 },
        });
    });
});
