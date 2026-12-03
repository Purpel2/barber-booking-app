/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { getSubscriptionBenefitBalance, revertSubscriptionUsage } from "@/lib/membership/subscription-benefits";
import { recordAuditLog } from "@/lib/admin/audit-logger";

vi.mock("@/lib/prisma", () => {
    const mockPrisma: any = {
        userSubscription: {
            findFirst: vi.fn(),
        },
        subscriptionUsage: {
            create: vi.fn(),
            deleteMany: vi.fn(),
        },
        reservation: {
            findUnique: vi.fn(),
            update: vi.fn(),
        },
        $transaction: vi.fn(async (cb) => {
            return cb(mockPrisma);
        }),
    };
    return { prisma: mockPrisma };
});

vi.mock("@/lib/admin/audit-logger", () => ({
    recordAuditLog: vi.fn().mockResolvedValue(true),
}));

import { prisma } from "@/lib/prisma";

describe("Klub VIP: limity i wykorzystanie pakietu", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("getSubscriptionBenefitBalance", () => {
        it("returns inactive state if user has no active subscription", async () => {
            (prisma.userSubscription.findFirst as any).mockResolvedValue(null);

            const balance = await getSubscriptionBenefitBalance("user-no-sub");

            expect(balance.hasActiveSubscription).toBe(false);
            expect(balance.canUseFreeVisit).toBe(false);
            expect(balance.fullServicesRemaining).toBe(0);
            expect(balance.refreshServicesRemaining).toBe(0);
        });

        it("calculates remaining benefits correctly with database quota and usages", async () => {
            const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
            const pastWeek = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

            (prisma.userSubscription.findFirst as any).mockResolvedValue({
                id: "sub-123",
                userId: "user-vip",
                createdAt: pastWeek,
                expiresAt: nextMonth,
                plan: {
                    id: "plan-sharp",
                    name: "Sharp",
                    benefitQuotas: [
                        {
                            id: "quota-1",
                            fullServicesCount: 2,
                            refreshServicesCount: 1,
                        },
                    ],
                },
                usages: [
                    {
                        id: "usage-1",
                        subscriptionId: "sub-123",
                        benefitType: "FULL_SERVICE",
                        usedAt: new Date(),
                    },
                ],
            });

            const balance = await getSubscriptionBenefitBalance("user-vip");

            expect(balance.hasActiveSubscription).toBe(true);
            expect(balance.planName).toBe("Sharp");
            expect(balance.fullServicesTotal).toBe(2);
            expect(balance.fullServicesUsed).toBe(1);
            expect(balance.fullServicesRemaining).toBe(1);
            expect(balance.refreshServicesTotal).toBe(1);
            expect(balance.refreshServicesUsed).toBe(0);
            expect(balance.refreshServicesRemaining).toBe(1);
            expect(balance.canUseFreeVisit).toBe(true);
        });

        it("disables free visit when quota is fully exhausted", async () => {
            const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

            (prisma.userSubscription.findFirst as any).mockResolvedValue({
                id: "sub-123",
                userId: "user-exhausted",
                createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
                expiresAt: nextMonth,
                plan: {
                    id: "plan-fresh",
                    name: "Fresh",
                    benefitQuotas: [
                        {
                            id: "quota-fresh",
                            fullServicesCount: 1,
                            refreshServicesCount: 0,
                        },
                    ],
                },
                usages: [
                    {
                        id: "usage-1",
                        subscriptionId: "sub-123",
                        benefitType: "FULL_SERVICE",
                        usedAt: new Date(),
                    },
                ],
            });

            const balance = await getSubscriptionBenefitBalance("user-exhausted");

            expect(balance.hasActiveSubscription).toBe(true);
            expect(balance.fullServicesTotal).toBe(1);
            expect(balance.fullServicesUsed).toBe(1);
            expect(balance.fullServicesRemaining).toBe(0);
            expect(balance.canUseFreeVisit).toBe(false);
        });

        it("brak wiersza MembershipBenefitQuota = brak darmowych wizyt (bez fallbacku do pliku JSON)", async () => {
            const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

            (prisma.userSubscription.findFirst as any).mockResolvedValue({
                id: "sub-fallback",
                userId: "user-fallback",
                createdAt: new Date(),
                expiresAt: nextMonth,
                plan: {
                    id: "plan-custom",
                    name: "Sharp",
                    benefitQuotas: [],
                },
                usages: [],
            });

            const balance = await getSubscriptionBenefitBalance("user-fallback");

            expect(balance.hasActiveSubscription).toBe(true);
            expect(balance.fullServicesTotal).toBe(0);
            expect(balance.fullServicesRemaining).toBe(0);
            expect(balance.canUseFreeVisit).toBe(false);
        });
    });

    describe("revertSubscriptionUsage", () => {
        it("deletes subscription usage records on reservation cancellation and logs audit", async () => {
            (prisma.subscriptionUsage.deleteMany as any).mockResolvedValue({
                count: 1,
            });

            const restored = await revertSubscriptionUsage("res-cancelled-123");

            expect(prisma.subscriptionUsage.deleteMany).toHaveBeenCalledWith({
                where: { reservationId: "res-cancelled-123" },
            });

            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "VIP_BENEFIT_REVERTED",
                    entity: "Reservation",
                    entityId: "res-cancelled-123",
                    reason: "Odwołanie wizyty — przywrócono limit darmowej wizyty w pakiecie VIP",
                })
            );

            expect(restored).toBe(true);
        });

        it("does not log audit if no usages were found to revert", async () => {
            (prisma.subscriptionUsage.deleteMany as any).mockResolvedValue({
                count: 0,
            });

            const restored = await revertSubscriptionUsage("res-non-vip");

            expect(restored).toBe(false);
            expect(recordAuditLog).not.toHaveBeenCalled();
        });
    });
});
