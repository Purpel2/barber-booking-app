/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
    evaluateNoShowState,
    checkAndCleanExpiredNoShowForUser,
    expireAllOutdatedNoShows,
    recordNoShowIncident,
} from "@/lib/reservations/no-show";
import {
    toggleClientNoShowBypassAction,
    expireClientOutdatedNoShowAction,
} from "@/app/admin/users/actions";

vi.mock("@/lib/prisma", () => {
    const mockPrisma: any = {
        user: {
            findUnique: vi.fn(),
            findMany: vi.fn(),
            update: vi.fn(),
        },
        reservation: {
            findUnique: vi.fn(),
            update: vi.fn(),
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        auditLog: {
            findFirst: vi.fn(),
        },
        salonSettings: {
            findUnique: vi.fn(),
        },
        notification: {
            create: vi.fn(),
        },
        $transaction: vi.fn(async (cb) => {
            return cb(mockPrisma);
        }),
    };
    return { prisma: mockPrisma };
});

vi.mock("@/lib/auth/permissions", () => ({
    assertPermission: vi.fn().mockResolvedValue({ id: "admin-1", role: "ADMIN" }),
}));

vi.mock("@/lib/admin/audit-logger", () => ({
    recordAuditLog: vi.fn().mockResolvedValue(true),
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

describe("No-Show: wygasanie po 60 dniach, bypass i blokada", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("evaluateNoShowState (Pure calculation)", () => {
        const referenceDate = new Date("2026-10-26T12:00:00Z");

        it("returns clean status for user with 0 strikes", () => {
            const res = evaluateNoShowState({
                noShowCount: 0,
                lastNoShowAt: null,
                noShowBypass: false,
                isBlocked: false,
                referenceDate,
            });

            expect(res.effectiveStrikes).toBe(0);
            expect(res.enforceOnlinePayment).toBe(false);
            expect(res.isBlocked).toBe(false);
            expect(res.isExpired).toBe(false);
            expect(res.statusLabel).toContain("Wszystko w porządku");
        });

        it("calculates active strike and remaining days within 60 days", () => {
            const lastDate = new Date("2026-10-06T12:00:00Z");

            const res = evaluateNoShowState({
                noShowCount: 1,
                lastNoShowAt: lastDate,
                noShowBypass: false,
                isBlocked: false,
                expirationDays: 60,
                referenceDate,
            });

            expect(res.effectiveStrikes).toBe(1);
            expect(res.daysRemaining).toBe(40);
            expect(res.isExpired).toBe(false);
            expect(res.enforceOnlinePayment).toBe(true);
            expect(res.statusLabel).toContain("1/3");
        });

        it("automatically expires strikes when older than 60 days", () => {
            const lastDate = new Date("2026-08-22T12:00:00Z");

            const res = evaluateNoShowState({
                noShowCount: 2,
                lastNoShowAt: lastDate,
                noShowBypass: false,
                isBlocked: false,
                expirationDays: 60,
                referenceDate,
            });

            expect(res.effectiveStrikes).toBe(0);
            expect(res.isExpired).toBe(true);
            expect(res.daysRemaining).toBe(0);
            expect(res.enforceOnlinePayment).toBe(false);
            expect(res.statusLabel).toContain("Ostrzeżenie wygasło");
        });

        it("blocks account when strikes reach maxNoShowStrikes", () => {
            const lastDate = new Date("2026-10-20T12:00:00Z");

            const res = evaluateNoShowState({
                noShowCount: 3,
                lastNoShowAt: lastDate,
                noShowBypass: false,
                isBlocked: false,
                maxNoShowStrikes: 3,
                referenceDate,
            });

            expect(res.effectiveStrikes).toBe(3);
            expect(res.isBlocked).toBe(true);
            expect(res.statusLabel).toContain("Konto zablokowane");
        });

        it("completely bypasses penalties when noShowBypass is true", () => {
            const lastDate = new Date("2026-10-20T12:00:00Z");

            const res = evaluateNoShowState({
                noShowCount: 3,
                lastNoShowAt: lastDate,
                noShowBypass: true,
                isBlocked: false,
                maxNoShowStrikes: 3,
                referenceDate,
            });

            expect(res.isBypassed).toBe(true);
            expect(res.effectiveStrikes).toBe(0);
            expect(res.isBlocked).toBe(false);
            expect(res.enforceOnlinePayment).toBe(false);
            expect(res.statusLabel).toContain("Zaufany klient");
        });
    });

    describe("checkAndCleanExpiredNoShowForUser", () => {
        it("resets strikes in database if older than expiration period", async () => {
            const { prisma } = await import("@/lib/prisma");
            const { recordAuditLog } = await import("@/lib/admin/audit-logger");

            const seventyDaysAgo = new Date(Date.now() - 70 * 24 * 60 * 60 * 1000);

            (prisma.user.findUnique as any).mockResolvedValue({
                id: "user-1",
                noShowCount: 2,
                lastNoShowAt: seventyDaysAgo,
                noShowBypass: false,
                isBlocked: false,
            });

            (prisma.salonSettings.findUnique as any).mockResolvedValue({
                id: "default",
                noShowExpirationDays: 60,
                maxNoShowStrikes: 3,
                autoUnblockOnClear: true,
                enforceOnlineOnStrikes: true,
            });

            const result = await checkAndCleanExpiredNoShowForUser("user-1");

            expect(result).not.toBeNull();
            expect(result?.isExpired).toBe(true);
            expect(prisma.user.update).toHaveBeenCalledWith({
                where: { id: "user-1" },
                data: {
                    noShowCount: 0,
                    lastNoShowAt: null,
                    isBlocked: false,
                },
            });
            expect(prisma.notification.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        userId: "user-1",
                        title: expect.stringContaining("wygasło"),
                    }),
                })
            );
            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "NO_SHOW_EXPIRED",
                    entityId: "user-1",
                })
            );
        });

        it("does not reset strikes if still within 60 days", async () => {
            const { prisma } = await import("@/lib/prisma");

            const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);

            (prisma.user.findUnique as any).mockResolvedValue({
                id: "user-2",
                noShowCount: 1,
                lastNoShowAt: tenDaysAgo,
                noShowBypass: false,
                isBlocked: false,
            });

            (prisma.salonSettings.findUnique as any).mockResolvedValue({
                id: "default",
                noShowExpirationDays: 60,
                maxNoShowStrikes: 3,
                autoUnblockOnClear: true,
            });

            const result = await checkAndCleanExpiredNoShowForUser("user-2");

            expect(result?.isExpired).toBe(false);
            expect(result?.effectiveStrikes).toBe(1);
            expect(prisma.user.update).not.toHaveBeenCalled();
        });
    });

    describe("expireAllOutdatedNoShows (Cron Batch)", () => {
        it("batch resets outdated no-show users", async () => {
            const { prisma } = await import("@/lib/prisma");

            (prisma.salonSettings.findUnique as any).mockResolvedValue({
                id: "default",
                noShowExpirationDays: 60,
                autoUnblockOnClear: true,
            });

            (prisma.user.findMany as any).mockResolvedValue([
                { id: "expired-user-1", noShowCount: 1, isBlocked: false },
                { id: "expired-user-2", noShowCount: 3, isBlocked: true },
            ]);

            const res = await expireAllOutdatedNoShows();

            expect(res.expiredCount).toBe(2);
            expect(prisma.user.update).toHaveBeenCalledTimes(2);
        });
    });

    describe("recordNoShowIncident", () => {
        it("records strike, updates lastNoShowAt, blocks user if reaching limit", async () => {
            const { prisma } = await import("@/lib/prisma");

            (prisma.reservation.findUnique as any).mockResolvedValue({
                id: "res-1",
                status: "CONFIRMED",
                user: {
                    id: "user-1",
                    noShowCount: 2,
                    noShowBypass: false,
                    isBlocked: false,
                },
            });

            (prisma.salonSettings.findUnique as any).mockResolvedValue({
                id: "default",
                maxNoShowStrikes: 3,
            });

            const res = await recordNoShowIncident({
                reservationId: "res-1",
                adminUserId: "admin-1",
            });

            expect(res.success).toBe(true);
            expect(res.willBlock).toBe(true);
            expect(res.isBypassed).toBe(false);

            expect(prisma.reservation.updateMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: "res-1", status: { notIn: ["NO_SHOW", "COMPLETED", "CANCELLED"] } },
                    data: expect.objectContaining({
                        status: "NO_SHOW",
                    }),
                })
            );

            expect(prisma.user.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: "user-1" },
                    data: expect.objectContaining({
                        noShowCount: 3,
                        isBlocked: true,
                        lastNoShowAt: expect.any(Date),
                    }),
                })
            );
        });

        it("applies bypass immunity and does not block user with noShowBypass", async () => {
            const { prisma } = await import("@/lib/prisma");

            (prisma.reservation.findUnique as any).mockResolvedValue({
                id: "res-2",
                status: "CONFIRMED",
                user: {
                    id: "user-vip",
                    noShowCount: 2,
                    noShowBypass: true,
                    isBlocked: false,
                },
            });

            (prisma.salonSettings.findUnique as any).mockResolvedValue({
                id: "default",
                maxNoShowStrikes: 3,
            });

            const res = await recordNoShowIncident({
                reservationId: "res-2",
                adminUserId: "admin-1",
            });

            expect(res.success).toBe(true);
            expect(res.isBypassed).toBe(true);
            expect(res.willBlock).toBe(false);

            expect(prisma.user.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: "user-vip" },
                    data: expect.objectContaining({
                        noShowCount: 2,
                        isBlocked: false,
                        lastNoShowAt: expect.any(Date),
                    }),
                })
            );
        });
    });

    describe("toggleClientNoShowBypassAction & expireClientOutdatedNoShowAction", () => {
        it("toggles bypass and unblocks user if blocked", async () => {
            const { prisma } = await import("@/lib/prisma");

            (prisma.user.findUnique as any).mockResolvedValue({
                id: "user-blocked",
                noShowBypass: false,
                isBlocked: true,
            });

            const res = await toggleClientNoShowBypassAction("user-blocked", true);

            expect(res.success).toBe(true);
            expect(res.noShowBypass).toBe(true);
            expect(prisma.user.update).toHaveBeenCalledWith({
                where: { id: "user-blocked" },
                data: {
                    noShowBypass: true,
                    isBlocked: false,
                },
            });
        });

        it("expireClientOutdatedNoShowAction executes expiration for client", async () => {
            const { prisma } = await import("@/lib/prisma");

            (prisma.user.findUnique as any).mockResolvedValue({
                id: "user-expired",
                noShowCount: 1,
                lastNoShowAt: new Date(Date.now() - 65 * 24 * 60 * 60 * 1000),
                noShowBypass: false,
                isBlocked: false,
            });

            (prisma.salonSettings.findUnique as any).mockResolvedValue({
                id: "default",
                noShowExpirationDays: 60,
                autoUnblockOnClear: true,
            });

            const res = await expireClientOutdatedNoShowAction("user-expired");

            expect(res.success).toBe(true);
            expect(res.evaluation?.isExpired).toBe(true);
        });
    });
});
