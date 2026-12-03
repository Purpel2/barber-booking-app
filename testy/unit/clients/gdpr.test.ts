/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
    fetchClientGdprDataPackage,
    generatePrintableGdprHtml,
    executeAnonymizeUserAccount,
} from "@/lib/admin/gdpr-tools";
import {
    exportClientGdprDataAction,
    anonymizeClientAccountAction,
} from "@/app/admin/users/actions";
import {
    exportMyGdprDataAction,
    deleteUserAccountAction,
} from "@/app/(site)/profile/actions";

vi.mock("@/lib/prisma", () => {
    const mockPrisma: any = {
        user: {
            findUnique: vi.fn(),
            update: vi.fn(),
        },
        reservation: {
            findMany: vi.fn(),
            updateMany: vi.fn(),
        },
        transaction: {
            findMany: vi.fn(),
        },
        userSubscription: {
            findMany: vi.fn(),
        },
        review: {
            findMany: vi.fn(),
        },
        notification: {
            findMany: vi.fn(),
            deleteMany: vi.fn(),
        },
        clientCutProfile: {
            deleteMany: vi.fn(),
        },
        contactInquiry: {
            deleteMany: vi.fn(),
        },
        clientBarberRestriction: {
            deleteMany: vi.fn(),
        },
        $executeRaw: vi.fn().mockResolvedValue(0),
        rateLimitEvent: { deleteMany: vi.fn(), findMany: vi.fn().mockResolvedValue([]), create: vi.fn() },
        $transaction: vi.fn(async (cb) => {
            return cb(mockPrisma);
        }),
    };
    return { prisma: mockPrisma };
});

vi.mock("@/lib/auth/permissions", () => ({
    assertPermission: vi.fn().mockResolvedValue({ id: "admin-user", role: "ADMIN" }),
}));

vi.mock("@/lib/admin/audit-logger", () => ({
    recordAuditLog: vi.fn().mockResolvedValue(true),
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

const mockGetUser = vi.fn();
const mockSignOut = vi.fn().mockResolvedValue({ error: null });

vi.mock("@/utils/supabase/server", () => ({
    createClient: vi.fn(async () => ({
        auth: {
            getUser: mockGetUser,
            signOut: mockSignOut,
        },
    })),
}));

describe("RODO: eksport danych i anonimizacja konta", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("fetchClientGdprDataPackage", () => {
        it("returns null if user does not exist", async () => {
            const { prisma } = await import("@/lib/prisma");
            (prisma.user.findUnique as any).mockResolvedValue(null);

            const result = await fetchClientGdprDataPackage("nonexistent-id");
            expect(result).toBeNull();
        });

        it("aggregates all user data into a structured GDPR package", async () => {
            const { prisma } = await import("@/lib/prisma");
            (prisma.user.findUnique as any).mockResolvedValue({
                id: "user-1",
                email: "jan.kowalski@example.com",
                firstName: "Jan",
                lastName: "Kowalski",
                fullName: "Jan Kowalski",
                phonePrefix: "+48",
                phoneBody: "500600700",
                role: "CLIENT",
                createdAt: new Date("2025-01-01"),
                tags: ["VIP", "BRODA"],
                preferences: { beverage: "Espresso" },
                barberNotes: "Lubi krótkie boki",
                noShowCount: 1,
                lastNoShowAt: null,
                noShowBypass: false,
                isBlocked: false,
                isArchived: false,
                reservations: [
                    {
                        id: "res-1",
                        startTime: new Date("2025-06-01T10:00:00Z"),
                        endTime: new Date("2025-06-01T10:45:00Z"),
                        status: "CONFIRMED",
                        serviceName: "Strzyżenie Brody",
                        servicePrice: 70,
                        cancelledAt: null,
                        cancelledBy: null,
                        cancellationReason: null,
                        barber: { name: "Mistrz Jan" },
                    },
                ],
                transactions: [
                    {
                        id: "tx-1",
                        number: "FV/2025/001",
                        createdAt: new Date("2025-06-01T10:45:00Z"),
                        totalAmount: 70,
                        paymentMethod: "CARD",
                        paymentType: "SINGLE",
                        type: "SALE",
                        isRefunded: false,
                    },
                ],
                subscriptions: [],
                reviews: [],
                notifications: [],
            });

            const data = await fetchClientGdprDataPackage("user-1");

            expect(data).not.toBeNull();
            expect(data?.profile.email).toBe("jan.kowalski@example.com");
            expect(data?.crmData.tags).toContain("VIP");
            expect(data?.reservations).toHaveLength(1);
            expect(data?.transactions).toHaveLength(1);
            expect(data?.transactions[0].totalAmount).toBe(70);
            expect(data?.exportMetadata.salonName).toBe("Fresh Cut Barbershop");
        });
    });

    describe("generatePrintableGdprHtml", () => {
        it("generates valid HTML document with print styles and data tables", () => {
            const sampleData = {
                exportMetadata: {
                    generatedAt: "2026-10-26T20:00:00Z",
                    salonName: "Fresh Cut Barbershop",
                    salonAddress: "ul. Marszałkowska 10/12, 00-626 Warszawa",
                    dpoContact: "iod@freshcut.pl",
                    legalBasis: "Art. 15 i 20 RODO",
                    statement: "Oświadczenie RODO",
                },
                profile: {
                    id: "user-1",
                    email: "jan.kowalski@example.com",
                    firstName: "Jan",
                    lastName: "Kowalski",
                    fullName: "Jan Kowalski",
                    phone: "+48 500600700",
                    role: "CLIENT",
                    createdAt: "2025-01-01T00:00:00.000Z",
                    updatedAt: "2025-01-01T00:00:00.000Z",
                    isVip: true,
                },
                crmData: {
                    tags: ["VIP"],
                    preferences: { beverage: "Espresso" },
                    technicalNotes: "Lubi krótkie boki",
                    restrictions: [],
                },
                reservations: [
                    {
                        id: "res-1",
                        startTime: "2025-06-01T10:00:00.000Z",
                        endTime: "2025-06-01T10:45:00.000Z",
                        status: "CONFIRMED",
                        totalPrice: 70,
                        paymentMethod: "CASH",
                        paymentStatus: "PAID",
                        barberName: "Mistrz Jan",
                        services: [{ name: "Strzyżenie Brody", price: 70, duration: 45 }],
                        internalNotes: null,
                    },
                ],
                transactions: [],
                subscriptions: [],
                reviews: [],
                notifications: [],
            };

            const html = generatePrintableGdprHtml(sampleData as any);

            expect(html).toContain("<!DOCTYPE html>");
            expect(html).toContain("Jan Kowalski");
            expect(html).toContain("jan.kowalski@example.com");
            expect(html).toContain("Strzyżenie Brody");
            expect(html).toContain("window.print()");
            expect(html).toContain("@media print");
        });
    });

    describe("executeAnonymizeUserAccount", () => {
        it("anonymizes personal fields, cancels upcoming appointments and creates audit log", async () => {
            const { prisma } = await import("@/lib/prisma");
            const { recordAuditLog } = await import("@/lib/admin/audit-logger");

            (prisma.user.findUnique as any).mockResolvedValue({
                id: "user-to-anonymize",
                email: "klient@example.com",
                firstName: "Tomasz",
                lastName: "Kowalski",
                isArchived: false,
                reservations: [{ id: "res-upcoming-1" }],
            });

            const result = await executeAnonymizeUserAccount({
                userId: "user-to-anonymize",
                requestedBy: "ADMIN",
                adminUserId: "admin-1",
                reason: "Żądanie klienta zgodnie z Art. 17 RODO",
            });

            expect(result.success).toBe(true);

            expect(prisma.reservation.updateMany).toHaveBeenCalledWith({
                where: {
                    userId: "user-to-anonymize",
                    status: { in: ["CONFIRMED", "PENDING_PAYMENT"] },
                    startTime: { gt: expect.any(Date) },
                },
                data: {
                    status: "CANCELLED",
                    cancellationReason: expect.stringContaining("admin-1"),
                },
            });

            expect(prisma.notification.deleteMany).toHaveBeenCalledWith({
                where: { userId: "user-to-anonymize" },
            });
            expect(prisma.clientCutProfile.deleteMany).toHaveBeenCalledWith({ where: { userId: "user-to-anonymize" } });
            expect((prisma as any).contactInquiry.deleteMany).toHaveBeenCalledWith({ where: { OR: expect.arrayContaining([{ userId: "user-to-anonymize" }]) } });
            expect(prisma.clientBarberRestriction.deleteMany).toHaveBeenCalledWith({
                where: { userId: "user-to-anonymize" },
            });

            expect(prisma.user.update).toHaveBeenCalledWith({
                where: { id: "user-to-anonymize" },
                data: expect.objectContaining({
                    email: expect.stringContaining("@gdpr.freshcut.local"),
                    firstName: "Klient",
                    lastName: "Zanonimizowany",
                    fullName: "Klient Zanonimizowany (RODO)",
                    phonePrefix: "+48",
                    phoneBody: "000000000",
                    isBlocked: true,
                    isArchived: true,
                    tags: [],
                }),
            });

            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "GDPR_ANONYMIZATION",
                    entityId: "user-to-anonymize",
                })
            );
        });

        it("fails gracefully if user does not exist", async () => {
            const { prisma } = await import("@/lib/prisma");
            (prisma.user.findUnique as any).mockResolvedValue(null);

            const result = await executeAnonymizeUserAccount({
                userId: "missing-user",
                requestedBy: "SELF",
            });

            expect(result.success).toBe(false);
            expect(result.error).toContain("Nie znaleziono");
        });
    });

    describe("anonymizeClientAccountAction", () => {
        it("rejects if confirmation word is not ANONIM", async () => {
            const result = await anonymizeClientAccountAction("user-1", "NIE_ANONIM");
            expect(result.error).toBeDefined();
            expect(result.error).toContain("ANONIM");
        });

        it("calls executeAnonymizeUserAccount when confirmed with ANONIM", async () => {
            const { prisma } = await import("@/lib/prisma");
            (prisma.user.findUnique as any).mockResolvedValue({
                id: "user-1",
                email: "test@example.com",
                reservations: [],
            });

            const result = await anonymizeClientAccountAction("user-1", "ANONIM");
            expect(result.success).toBe(true);
        });
    });

    describe("exportClientGdprDataAction and exportMyGdprDataAction", () => {
        it("exportClientGdprDataAction exports data for admin", async () => {
            const { prisma } = await import("@/lib/prisma");
            (prisma.user.findUnique as any).mockResolvedValue({
                id: "user-1",
                email: "test@example.com",
                firstName: "Jan",
                lastName: "Kowalski",
                fullName: "Jan Kowalski",
                role: "CLIENT",
                createdAt: new Date(),
                tags: [],
                preferences: null,
                reservations: [],
                transactions: [],
                subscriptions: [],
                reviews: [],
                notifications: [],
            });

            const result = await exportClientGdprDataAction("user-1");
            expect(result.success).toBe(true);
            expect(result.dataPackage).toBeDefined();
            expect(result.htmlContent).toBeDefined();
        });

        it("exportMyGdprDataAction exports data for the current session user", async () => {
            const { prisma } = await import("@/lib/prisma");
            mockGetUser.mockResolvedValue({
                data: { user: { id: "current-user", email: "me@example.com" } },
                error: null,
            });

            (prisma.user.findUnique as any).mockResolvedValue({
                id: "current-user",
                email: "me@example.com",
                firstName: "Marek",
                lastName: "Nowak",
                fullName: "Marek Nowak",
                role: "CLIENT",
                createdAt: new Date(),
                tags: [],
                preferences: null,
                reservations: [],
                transactions: [],
                subscriptions: [],
                reviews: [],
                notifications: [],
            });

            const result = await exportMyGdprDataAction();
            expect(result.success).toBe(true);
            expect(result.dataPackage?.profile.id).toBe("current-user");
        });

        it("deleteUserAccountAction invokes executeAnonymizeUserAccount with SELF", async () => {
            const { prisma } = await import("@/lib/prisma");
            mockGetUser.mockResolvedValue({
                data: { user: { id: "self-user", email: "self@example.com" } },
                error: null,
            });

            (prisma.user.findUnique as any).mockResolvedValue({
                id: "self-user",
                email: "self@example.com",
                firstName: "Anna",
                lastName: "Kowalska",
                reservations: [],
            });

            const result = await deleteUserAccountAction();
            expect(result.success).toBe(true);
            expect(result.message).toContain("zanonimizowane");
        });
    });
});
