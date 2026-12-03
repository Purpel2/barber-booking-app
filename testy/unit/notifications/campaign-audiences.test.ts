/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
    getAudienceFilterFields,
    translateAudienceFilterToPrisma,
} from "@/lib/admin/audience-filters";
import type { FilterGroup } from "@/lib/admin/filter-translator";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        user: {
            count: vi.fn(),
            findMany: vi.fn(),
        },
        segment: {
            findMany: vi.fn(),
            findUnique: vi.fn(),
            create: vi.fn(),
            upsert: vi.fn(),
            delete: vi.fn(),
        },
        notificationDeliveryLog: {
            findMany: vi.fn(),
            count: vi.fn(),
            createMany: vi.fn(),
        },
        notificationCampaign: {
            create: vi.fn(),
        },
        notification: {
            createMany: vi.fn(),
        },
        barber: {
            findMany: vi.fn(),
        },
    },
}));

vi.mock("@/lib/auth/permissions", () => ({
    assertPermission: vi.fn().mockResolvedValue(true),
}));

vi.mock("@/lib/admin/audit-logger", () => ({
    recordAuditLog: vi.fn().mockResolvedValue(true),
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

describe("Grupy odbiorców kampanii: pola, filtry i akcje", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("Audience Filter Fields Schema", () => {
        it("returns all expected audience fields with proper types and operators", () => {
            const barbers = [
                { id: "b1", name: "Jan Barber" },
                { id: "b2", name: "Adam Barber" },
            ];
            const fields = getAudienceFilterFields(barbers);

            const fieldIds = fields.map((f) => f.id);
            expect(fieldIds).toContain("fullName");
            expect(fieldIds).toContain("email");
            expect(fieldIds).toContain("isVip");
            expect(fieldIds).toContain("inactiveDays");
            expect(fieldIds).toContain("noShowStrikes");
            expect(fieldIds).toContain("favoriteBarberId");

            const barberField = fields.find((f) => f.id === "favoriteBarberId");
            expect(barberField?.type).toBe("enum");
            expect(barberField?.options).toEqual([
                { label: "Jan Barber", value: "b1" },
                { label: "Adam Barber", value: "b2" },
            ]);
        });
    });

    describe("Filter Group to Prisma Where Translation", () => {
        it("translates empty group to base non-archived user filter", () => {
            const emptyGroup: FilterGroup = {
                id: "root",
                conjunction: "AND",
                conditions: [],
            };

            const where = translateAudienceFilterToPrisma(emptyGroup);
            expect(where).toEqual({ isArchived: false, deletedAt: null });
        });

        it("translates isVip=true condition into active VIP subscription check", () => {
            const group: FilterGroup = {
                id: "root",
                conjunction: "AND",
                conditions: [
                    {
                        id: "c1",
                        field: "isVip",
                        operator: "equals",
                        value: true,
                    },
                ],
            };

            const where = translateAudienceFilterToPrisma(group);
            expect(where).toHaveProperty("AND");
            const andArray = (where as any).AND;
            expect(andArray[0]).toEqual({ isArchived: false, deletedAt: null });
            expect(andArray[1]).toEqual({
                subscriptions: {
                    some: {
                        status: "ACTIVE",
                        expiresAt: { gt: expect.any(Date) },
                    },
                },
            });
        });

        it("translates isVip=false condition into NOT condition", () => {
            const group: FilterGroup = {
                id: "root",
                conjunction: "AND",
                conditions: [
                    {
                        id: "c1",
                        field: "isVip",
                        operator: "equals",
                        value: false,
                    },
                ],
            };

            const where = translateAudienceFilterToPrisma(group);
            const andArray = (where as any).AND;
            expect(andArray[1]).toEqual({
                NOT: {
                    subscriptions: {
                        some: {
                            status: "ACTIVE",
                            expiresAt: { gt: expect.any(Date) },
                        },
                    },
                },
            });
        });

        it("translates inactiveDays gt condition based on last reservation date", () => {
            const group: FilterGroup = {
                id: "root",
                conjunction: "AND",
                conditions: [
                    {
                        id: "c2",
                        field: "inactiveDays",
                        operator: "gt",
                        value: 60,
                    },
                ],
            };

            const where = translateAudienceFilterToPrisma(group);
            const andArray = (where as any).AND;
            expect(andArray[1]).toEqual({
                reservations: {
                    none: {
                        startTime: { gte: expect.any(Date) },
                        status: { in: ["CONFIRMED", "COMPLETED", "IN_PROGRESS"] },
                    },
                },
            });
        });

        it("translates noShowStrikes gte into noShowCount condition", () => {
            const group: FilterGroup = {
                id: "root",
                conjunction: "AND",
                conditions: [
                    {
                        id: "c3",
                        field: "noShowStrikes",
                        operator: "gte",
                        value: 2,
                    },
                ],
            };

            const where = translateAudienceFilterToPrisma(group);
            const andArray = (where as any).AND;
            expect(andArray[1]).toEqual({
                noShowCount: { gte: 2 },
            });
        });

        it("translates favoriteBarberId equals condition", () => {
            const group: FilterGroup = {
                id: "root",
                conjunction: "AND",
                conditions: [
                    {
                        id: "c4",
                        field: "favoriteBarberId",
                        operator: "equals",
                        value: "barber-jan",
                    },
                ],
            };

            const where = translateAudienceFilterToPrisma(group);
            const andArray = (where as any).AND;
            expect(andArray[1]).toEqual({
                favoriteBarberId: "barber-jan",
            });
        });
    });

    describe("Audience Segment Server Actions", () => {
        it("saves a new segment into database with serialized filterJson", async () => {
            const { prisma } = await import("@/lib/prisma");
            const { saveSegmentAction } = await import("@/app/admin/communications/actions");

            const mockCreatedSegment = {
                id: "seg-101",
                name: "Zagrożeni odejściem VIP",
                description: "Klienci VIP nieobecni > 45 dni",
                filterJson: { conjunction: "AND", conditions: [] },
                createdAt: new Date(),
            };

            (prisma.segment.upsert as any).mockResolvedValue(mockCreatedSegment);

            const result = await saveSegmentAction({
                name: "Zagrożeni odejściem VIP",
                description: "Klienci VIP nieobecni > 45 dni",
                filterJson: { conjunction: "AND", conditions: [] } as any,
            });

            expect(result.success).toBe(true);
            expect(result.segment?.id).toBe("seg-101");
            expect(prisma.segment.upsert).toHaveBeenCalledWith({
                where: { name: "Zagrożeni odejściem VIP" },
                create: {
                    name: "Zagrożeni odejściem VIP",
                    description: "Klienci VIP nieobecni > 45 dni",
                    filterJson: { conjunction: "AND", conditions: [] },
                },
                update: {
                    description: "Klienci VIP nieobecni > 45 dni",
                    filterJson: { conjunction: "AND", conditions: [] },
                },
            });
        });

        it("deletes a segment and returns success", async () => {
            const { prisma } = await import("@/lib/prisma");
            const { deleteSegmentAction } = await import("@/app/admin/communications/actions");

            (prisma.segment.delete as any).mockResolvedValue({ id: "seg-101" });

            const result = await deleteSegmentAction("seg-101");
            expect(result.success).toBe(true);
            expect(prisma.segment.delete).toHaveBeenCalledWith({
                where: { id: "seg-101" },
            });
        });

        it("previews audience size for a given FilterGroup", async () => {
            const { prisma } = await import("@/lib/prisma");
            const { previewSegmentAudienceAction } = await import("@/app/admin/communications/actions");

            (prisma.barber.findMany as any).mockResolvedValue([]);
            (prisma.user.count as any).mockResolvedValue(42);
            (prisma.user.findMany as any).mockResolvedValue([
                {
                    id: "u-1",
                    fullName: "Jan Kowalski",
                    email: "jan@freshcut.pl",
                    phonePrefix: "+48",
                    phoneBody: "500600700",
                    noShowCount: 0,
                },
            ]);

            const filterGroup: FilterGroup = {
                id: "root",
                conjunction: "AND",
                conditions: [
                    { id: "c1", field: "fullName", operator: "contains", value: "Kowalski" },
                ],
            };

            const result = await previewSegmentAudienceAction(filterGroup);
            expect(result.success).toBe(true);
            expect(result.count).toBe(42);
            expect(result.samples).toHaveLength(1);
            expect(result.samples?.[0].fullName).toBe("Jan Kowalski");
            expect(prisma.user.count).toHaveBeenCalledWith({
                where: expect.objectContaining({
                    AND: expect.any(Array),
                }),
            });
        });

        it("fetches paginated notification delivery logs with channel and status filtering", async () => {
            const { prisma } = await import("@/lib/prisma");
            const { getDeliveryLogsAction } = await import("@/app/admin/communications/actions");

            const mockLogs = [
                {
                    id: "log-1",
                    userId: "u-1",
                    recipient: "test@freshcut.pl",
                    channel: "EMAIL_24H",
                    status: "DELIVERED",
                    error: null,
                    referenceId: "res-123",
                    campaignId: null,
                    campaign: null,
                    sentAt: new Date(),
                },
            ];

            (prisma.notificationDeliveryLog.findMany as any).mockResolvedValue(mockLogs);
            (prisma.notificationDeliveryLog.count as any).mockResolvedValue(1);
            (prisma.user.findMany as any).mockResolvedValue([
                { id: "u-1", fullName: "Marek Testowy" },
            ]);

            const result = await getDeliveryLogsAction({
                page: 1,
                limit: 25,
                channel: "EMAIL",
                status: "DELIVERED",
                search: "Marek",
            });

            expect(result.success).toBe(true);
            expect(result.totalCount).toBe(1);
            expect(result.logs?.[0]?.recipient).toBe("test@freshcut.pl");
            expect(result.logs?.[0]?.userName).toBe("Marek Testowy");
            expect(prisma.notificationDeliveryLog.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        channel: { startsWith: "EMAIL" },
                        status: "DELIVERED",
                    }),
                    skip: 0,
                    take: 25,
                })
            );
        });

    });
});
