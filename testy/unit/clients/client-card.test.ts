/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { checkClientBarberRestriction } from "@/lib/reservations/restrictions";

vi.mock("@/lib/prisma", () => {
    const mockPrisma: any = {
        user: {
            findUnique: vi.fn(),
            findMany: vi.fn(),
            update: vi.fn(),
        },
        clientBarberRestriction: {
            findUnique: vi.fn(),
            findMany: vi.fn(),
            upsert: vi.fn(),
            delete: vi.fn(),
            deleteMany: vi.fn(),
        },
        barber: {
            findMany: vi.fn(),
            findUnique: vi.fn(),
        },
        reservation: {
            updateMany: vi.fn(),
            findUnique: vi.fn(),
        },
        transaction: {
            updateMany: vi.fn(),
        },
        review: {
            updateMany: vi.fn(),
        },
        userSubscription: {
            updateMany: vi.fn(),
        },
        notification: {
            updateMany: vi.fn(),
            create: vi.fn(),
        },
        $transaction: vi.fn(async (cb) => {
            return cb(mockPrisma);
        }),
    };
    return { prisma: mockPrisma };
});

vi.mock("@/lib/auth/permissions", () => ({
    assertPermission: vi.fn().mockResolvedValue(true),
}));

vi.mock("@/lib/admin/audit-logger", () => ({
    recordAuditLog: vi.fn().mockResolvedValue(true),
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

describe("Karta klienta: tagi, preferencje, wykluczenia barberów i scalanie kont", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("1. checkClientBarberRestriction", () => {
        it("returns isRestricted: false when userId or barberId is missing", async () => {
            const res1 = await checkClientBarberRestriction(null, "barber-1");
            expect(res1.isRestricted).toBe(false);

            const res2 = await checkClientBarberRestriction("user-1", undefined);
            expect(res2.isRestricted).toBe(false);
        });

        it("returns isRestricted: false when no restriction exists in database", async () => {
            const { prisma } = await import("@/lib/prisma");
            (prisma.clientBarberRestriction.findUnique as any).mockResolvedValue(null);

            const res = await checkClientBarberRestriction("user-1", "barber-1");
            expect(res.isRestricted).toBe(false);
            expect(prisma.clientBarberRestriction.findUnique).toHaveBeenCalledWith({
                where: {
                    userId_barberId: {
                        userId: "user-1",
                        barberId: "barber-1",
                    },
                },
                select: { reason: true },
            });
        });

        it("returns isRestricted: true and custom reason when restriction is found", async () => {
            const { prisma } = await import("@/lib/prisma");
            (prisma.clientBarberRestriction.findUnique as any).mockResolvedValue({
                reason: "Konflikt personalny - prośba klienta",
            });

            const res = await checkClientBarberRestriction("user-1", "barber-1");
            expect(res.isRestricted).toBe(true);
            expect(res.reason).toBe("Konflikt personalny - prośba klienta");
        });
    });

    describe("2. Tagi i Preferencje Klienta (updateClientTagsAndPreferencesAction)", () => {
        it("saves clean unique tags and structured preferences, recording audit log", async () => {
            const { prisma } = await import("@/lib/prisma");
            const { recordAuditLog } = await import("@/lib/admin/audit-logger");
            const { updateClientTagsAndPreferencesAction } = await import("@/app/admin/users/actions");

            (prisma.user.update as any).mockResolvedValue({});

            const res = await updateClientTagsAndPreferencesAction("user-100", {
                tags: ["VIP", " Punktualny ", "VIP", "Broda"],
                preferences: {
                    favoriteDrink: "Espresso",
                    hairStyle: "Skin Fade",
                    allergies: "Brak",
                    notes: "Góra tylko nożyczkami",
                },
            });

            expect(res.success).toBe(true);
            expect(res.tags).toEqual(["VIP", "Punktualny", "Broda"]);
            expect(prisma.user.update).toHaveBeenCalledWith({
                where: { id: "user-100" },
                data: {
                    tags: ["VIP", "Punktualny", "Broda"],
                    preferences: {
                        favoriteDrink: "Espresso",
                        hairStyle: "Skin Fade",
                        allergies: "Brak",
                        notes: "Góra tylko nożyczkami",
                    },
                },
            });

            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "UPDATE_CLIENT_PREFERENCES",
                    entity: "User",
                    entityId: "user-100",
                })
            );
        });
    });

    describe("3. Reguły Wykluczenia Fryzjera (ClientBarberRestriction Actions)", () => {
        it("adds a new barber restriction and records audit log", async () => {
            const { prisma } = await import("@/lib/prisma");
            const { recordAuditLog } = await import("@/lib/admin/audit-logger");
            const { addClientBarberRestrictionAction } = await import("@/app/admin/users/actions");

            const mockRestriction = {
                id: "res-1",
                userId: "user-100",
                barberId: "barber-adam",
                reason: "Klient nie chce cięcia maszynką tego fryzjera",
                createdAt: new Date(),
                barber: { name: "Adam Barber" },
            };

            (prisma.clientBarberRestriction.upsert as any).mockResolvedValue(mockRestriction);

            const result = await addClientBarberRestrictionAction(
                "user-100",
                "barber-adam",
                "Klient nie chce cięcia maszynką tego fryzjera"
            );

            expect(result.success).toBe(true);
            expect(result.restriction?.barberName).toBe("Adam Barber");
            expect(prisma.clientBarberRestriction.upsert).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: {
                        userId_barberId: {
                            userId: "user-100",
                            barberId: "barber-adam",
                        },
                    },
                })
            );
            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "CLIENT_RESTRICTION_ADDED",
                    entityId: "res-1",
                })
            );
        });

        it("removes a restriction and logs the event", async () => {
            const { prisma } = await import("@/lib/prisma");
            const { recordAuditLog } = await import("@/lib/admin/audit-logger");
            const { removeClientBarberRestrictionAction } = await import("@/app/admin/users/actions");

            (prisma.clientBarberRestriction.delete as any).mockResolvedValue({
                id: "res-1",
                barber: { name: "Adam Barber" },
            });

            const result = await removeClientBarberRestrictionAction("res-1", "user-100");
            expect(result.success).toBe(true);
            expect(prisma.clientBarberRestriction.delete).toHaveBeenCalledWith({
                where: { id: "res-1" },
                include: { barber: { select: { name: true } } },
            });
            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "CLIENT_RESTRICTION_REMOVED",
                    entityId: "res-1",
                })
            );
        });
    });

    describe("4. Wyszukiwanie Kandydatów do Scalenia (searchUsersForMergeAction)", () => {
        it("returns users matching query excluding current user ID", async () => {
            const { prisma } = await import("@/lib/prisma");
            const { searchUsersForMergeAction } = await import("@/app/admin/users/actions");

            const mockUsers = [
                {
                    id: "user-2",
                    fullName: "Tomasz Kowal",
                    email: "tomasz@kowal.pl",
                    phonePrefix: "+48",
                    phoneBody: "501502503",
                    role: "USER",
                    isGuest: true,
                    createdAt: new Date(),
                    _count: { reservations: 4 },
                },
            ];

            (prisma.user.findMany as any).mockResolvedValue(mockUsers);

            const result = await searchUsersForMergeAction("Kowal", "user-current");
            expect(result).toHaveLength(1);
            expect(result[0].id).toBe("user-2");
            expect(result[0].visitsCount).toBe(4);
            expect(prisma.user.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        id: { not: "user-current" },
                        isArchived: false,
                    }),
                })
            );
        });
    });

    describe("5. Scalanie Kont Klientów (mergeUserAccountsAction)", () => {
        it("rejects merge when source and target IDs are the same", async () => {
            const { mergeUserAccountsAction } = await import("@/app/admin/users/actions");

            const res = await mergeUserAccountsAction({
                sourceUserId: "user-1",
                targetUserId: "user-1",
            });

            expect(res.error).toBe("Nie można scalić konta z samym sobą.");
        });

        it("performs complete atomic merge, reassigns reservations and archives source user", async () => {
            const { prisma } = await import("@/lib/prisma");
            const { recordAuditLog } = await import("@/lib/admin/audit-logger");
            const { mergeUserAccountsAction } = await import("@/app/admin/users/actions");

            const mockSourceUser = {
                id: "user-source",
                email: "source@freshcut.pl",
                fullName: "Jan Kowalski (Gość)",
                isArchived: false,
                noShowCount: 1,
                tags: ["Kawa z mlekiem", "Nowy"],
                preferences: { favoriteDrink: "Espresso" },
                technicalNotes: "Cięcie maszynką",
                reservations: [{ id: "res-1" }, { id: "res-2" }],
                transactions: [{ id: "tx-1" }],
            };

            const mockTargetUser = {
                id: "user-target",
                email: "target@freshcut.pl",
                fullName: "Jan Kowalski",
                isArchived: false,
                noShowCount: 0,
                tags: ["VIP"],
                preferences: { hairStyle: "Classic Fade" },
                technicalNotes: "Alergia na alkohol",
            };

            (prisma.user.findUnique as any)
                .mockResolvedValueOnce(mockSourceUser)
                .mockResolvedValueOnce(mockTargetUser);

            (prisma.clientBarberRestriction.findMany as any).mockResolvedValue([]);

            const result = await mergeUserAccountsAction({
                sourceUserId: "user-source",
                targetUserId: "user-target",
            });

            expect(result.success).toBe(true);
            expect(result.reservationsMoved).toBe(2);
            expect(result.transactionsMoved).toBe(1);

            expect(prisma.reservation.updateMany).toHaveBeenCalledWith({
                where: { userId: "user-source" },
                data: { userId: "user-target" },
            });

            expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
                where: { userId: "user-source" },
                data: { userId: "user-target" },
            });

            expect(prisma.user.update).toHaveBeenCalledWith({
                where: { id: "user-target" },
                data: expect.objectContaining({
                    tags: expect.arrayContaining(["VIP", "Kawa z mlekiem", "Nowy"]),
                    noShowCount: 1,
                }),
            });

            expect(prisma.user.update).toHaveBeenCalledWith({
                where: { id: "user-source" },
                data: expect.objectContaining({
                    isArchived: true,
                    deletedAt: expect.any(Date),
                }),
            });

            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "USER_MERGE",
                    entityId: "user-target",
                })
            );
        });
    });
});
