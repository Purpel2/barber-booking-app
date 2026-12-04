import { describe, it, expect, vi, beforeEach } from "vitest";
import { hasPermission, assertPermission, type CurrentUserWithStaff } from "@/lib/auth/permissions";
import { isFeatureEnabled, assertFeatureEnabled } from "@/lib/settings/features";
import { getAdminAuditLogs } from "@/app/admin/audit/actions";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        salonSettings: {
            findUnique: vi.fn(),
        },
        auditLog: {
            findMany: vi.fn(),
            count: vi.fn(),
            create: vi.fn(),
        },
        user: {
            findUnique: vi.fn(),
        },
    },
}));

vi.mock("@/utils/supabase/server", () => ({
    createClient: vi.fn().mockResolvedValue({
        auth: {
            getUser: vi.fn(),
        },
    }),
}));

vi.mock("next/navigation", () => ({
    redirect: vi.fn((url: string) => {
        throw new Error(`REDIRECT:${url}`);
    }),
    unstable_rethrow: vi.fn(),
}));

describe("Uprawnienia, moduły salonu i dziennik zdarzeń", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("1. hasPermission (Granularne uprawnienia RBAC)", () => {
        const adminUser: CurrentUserWithStaff = {
            id: "u-admin",
            email: "admin@freshcut.pl",
            firstName: "Szef",
            lastName: "Salonu",
            fullName: "Szef Salonu",
            role: "ADMIN",
            isBlocked: false,
            isArchived: false,
            customPermissions: [],
        };

        const staffWithRole: CurrentUserWithStaff = {
            id: "u-staff",
            email: "fryzjer@freshcut.pl",
            firstName: "Marek",
            lastName: "Barber",
            fullName: "Marek Barber",
            role: "STAFF",
            isBlocked: false,
            isArchived: false,
            customPermissions: [],
            staffRole: {
                id: "role-barber",
                name: "Barber",
                isProvider: true,
                color: "#e05252",
                permissions: ["VIEW_SALON_CALENDAR", "MANAGE_APPOINTMENTS"],
            },
        };

        const staffWithCustom: CurrentUserWithStaff = {
            id: "u-staff-custom",
            email: "recepcja@freshcut.pl",
            firstName: "Anna",
            lastName: "Recepcja",
            fullName: "Anna Recepcja",
            role: "STAFF",
            isBlocked: false,
            isArchived: false,
            customPermissions: ["VIEW_FINANCES", "VIEW_CUSTOMERS"],
        };

        const regularUser: CurrentUserWithStaff = {
            id: "u-client",
            email: "klient@example.com",
            firstName: "Jan",
            lastName: "Kowalski",
            fullName: "Jan Kowalski",
            role: "USER",
            isBlocked: false,
            isArchived: false,
            customPermissions: [],
        };

        it("ADMIN ma automatyczny dostęp do każdego uprawnienia biznesowego", () => {
            expect(hasPermission(adminUser, "VIEW_SALON_CALENDAR")).toBe(true);
            expect(hasPermission(adminUser, "VIEW_FINANCES")).toBe(true);
            expect(hasPermission(adminUser, "MANAGE_SETTINGS")).toBe(true);
            expect(hasPermission(adminUser, "ISSUE_REFUNDS")).toBe(true);
        });

        it("STAFF posiada uprawnienia wynikające ze swojej roli StaffRole", () => {
            expect(hasPermission(staffWithRole, "VIEW_SALON_CALENDAR")).toBe(true);
            expect(hasPermission(staffWithRole, "MANAGE_APPOINTMENTS")).toBe(true);
            expect(hasPermission(staffWithRole, "MANAGE_SETTINGS")).toBe(false);
            expect(hasPermission(staffWithRole, "VIEW_FINANCES")).toBe(false);
        });

        it("STAFF posiada uprawnienia zdefiniowane indywidualnie (customPermissions)", () => {
            expect(hasPermission(staffWithCustom, "VIEW_FINANCES")).toBe(true);
            expect(hasPermission(staffWithCustom, "VIEW_CUSTOMERS")).toBe(true);
            expect(hasPermission(staffWithCustom, "MANAGE_SERVICES")).toBe(false);
        });

        it("USER (zwykły klient) nie ma żadnych uprawnień w panelu", () => {
            expect(hasPermission(regularUser, "VIEW_SALON_CALENDAR")).toBe(false);
            expect(hasPermission(regularUser, "VIEW_FINANCES")).toBe(false);
        });

        it("assertPermission rzuca błąd braku uprawnień jeśli użytkownik nie ma prawa", async () => {
            const { createClient } = await import("@/utils/supabase/server");
            vi.mocked(createClient).mockResolvedValue({
                auth: {
                    getUser: vi.fn().mockResolvedValue({
                        data: { user: { id: "u-staff" } },
                        error: null,
                    }),
                },
            } as unknown as Awaited<ReturnType<typeof createClient>>);

            vi.mocked(prisma.user.findUnique).mockResolvedValue(staffWithRole as unknown as Awaited<ReturnType<typeof prisma.user.findUnique>>);

            await expect(assertPermission("MANAGE_SETTINGS")).rejects.toThrow(
                "Brak wymaganych uprawnień: MANAGE_SETTINGS"
            );
        });
    });

    describe("2. Feature Flags (Moduły biznesowe w SalonSettings)", () => {
        it("powinien prawidłowo odczytać włączony moduł Klubu VIP", async () => {
            vi.mocked(prisma.salonSettings.findUnique).mockResolvedValue({
                id: "default",
                moduleVipClubEnabled: true,
            } as unknown as Awaited<ReturnType<typeof prisma.salonSettings.findUnique>>);

            expect(await isFeatureEnabled("vipClub")).toBe(true);
            await expect(assertFeatureEnabled("vipClub")).resolves.not.toThrow();
        });

        it("powinien zgłosić błąd i zablokować akcję gdy moduł jest wyłączony", async () => {
            vi.mocked(prisma.salonSettings.findUnique).mockResolvedValue({
                id: "default",
                moduleVipClubEnabled: false,
            } as unknown as Awaited<ReturnType<typeof prisma.salonSettings.findUnique>>);

            await expect(assertFeatureEnabled("vipClub")).rejects.toThrow("Moduł 'vipClub' został wyłączony w konfiguracji salonu.");
        });

        it("powinien obsłużyć flagę vipClub (jedyny moduł opcjonalny)", async () => {
            vi.mocked(prisma.salonSettings.findUnique).mockResolvedValue({
                id: "default",
                moduleVipClubEnabled: false,
            } as unknown as Awaited<ReturnType<typeof prisma.salonSettings.findUnique>>);

            expect(await isFeatureEnabled("vipClub")).toBe(false);
        });
    });

    describe("3. getAdminAuditLogs (Przeglądarka AuditLog)", () => {
        it("powinien pobierać wpisy z filtrowaniem akcji i encji", async () => {
            const { createClient } = await import("@/utils/supabase/server");
            vi.mocked(createClient).mockResolvedValue({
                auth: {
                    getUser: vi.fn().mockResolvedValue({
                        data: { user: { id: "u-admin" } },
                        error: null,
                    }),
                },
            } as unknown as Awaited<ReturnType<typeof createClient>>);

            vi.mocked(prisma.user.findUnique).mockResolvedValue({
                id: "u-admin",
                role: "ADMIN",
                isArchived: false,
            } as unknown as Awaited<ReturnType<typeof prisma.user.findUnique>>);

            vi.mocked(prisma.auditLog.findMany).mockResolvedValue([
                {
                    id: "log-1",
                    action: "TRANSACTION_REFUND",
                    entity: "Transaction",
                    entityId: "tx-100",
                    reason: "Zwrot na życzenie klienta",
                    ipAddress: "127.0.0.1",
                    userAgent: "Mozilla/5.0",
                    createdAt: new Date("2026-10-26T17:00:00Z"),
                    oldValues: { paymentStatus: "PAID" },
                    newValues: { paymentStatus: "REFUNDED" },
                    user: {
                        id: "u-admin",
                        fullName: "Szef Salonu",
                        email: "admin@freshcut.pl",
                        role: "ADMIN",
                        avatarUrl: null,
                    },
                },
            ] as unknown as Awaited<ReturnType<typeof prisma.auditLog.findMany>>);

            vi.mocked(prisma.auditLog.count).mockResolvedValue(1);

            const result = await getAdminAuditLogs({
                action: "TRANSACTION_REFUND",
                entity: "Transaction",
            });

            expect(prisma.auditLog.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        action: "TRANSACTION_REFUND",
                        entity: "Transaction",
                    }),
                })
            );

            expect(result.totalCount).toBe(1);
            expect(result.logs[0].action).toBe("TRANSACTION_REFUND");
            expect(result.logs[0].entity).toBe("Transaction");
        });
    });
});
