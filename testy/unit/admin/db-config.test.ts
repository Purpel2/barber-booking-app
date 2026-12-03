/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => {
    const p: any = {
        salonHoliday: { deleteMany: vi.fn((a) => ({ op: "hDel", a })), upsert: vi.fn((a) => ({ op: "hUp", a })), findMany: vi.fn() },
        timeSlotBlock: { deleteMany: vi.fn((a) => ({ op: "bDel", a })), upsert: vi.fn((a) => ({ op: "bUp", a })), findMany: vi.fn() },
        communicationTemplate: { findMany: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
    };
    p.$transaction = vi.fn(async (ops: unknown[]) => ops);
    return { prisma: p };
});
vi.mock("@/lib/calendar/blocked-slots", () => ({ getBlockedRangesForTarget: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { getSalonRules, saveSalonRules } from "@/lib/salon-rules";
import { resolvePlanQuota } from "@/lib/membership/plan-quota";

beforeEach(() => vi.clearAllMocks());

describe("Konfiguracja wyłącznie w bazie", () => {
    it("saveSalonRules usuwa wiersze usunięte w edytorze (tylko zakres SALON) i robi upsert reszty w jednej transakcji", async () => {
        const ok = await saveSalonRules({
            holidays: [{ id: "h-0101", date: "01-01", name: "Nowy Rok", isClosed: true }],
            blockedSlots: [{ id: "b1", dayOfWeek: 4, startMinute: 600, endMinute: 660, reason: "Serwis", isActive: true }],
        });
        expect(ok).toBe(true);
        expect(prisma.salonHoliday.deleteMany).toHaveBeenCalledWith({ where: { id: { notIn: ["h-0101"] } } });
        expect(prisma.timeSlotBlock.deleteMany).toHaveBeenCalledWith({ where: { scope: "SALON", id: { notIn: ["b1"] } } });
        expect(prisma.timeSlotBlock.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ scope: "SALON", daysOfWeek: [4] }) }));
        expect((prisma.$transaction as any).mock.calls[0][0]).toHaveLength(4);
    });

    it("getSalonRules czyta TimeSlotBlock(SALON) + SalonHoliday", async () => {
        (prisma.timeSlotBlock.findMany as any).mockResolvedValue([
            { id: "b1", title: "Serwis", reason: null, dayOfWeek: 4, daysOfWeek: [], startDate: null, endDate: null, isAllDay: false, startMinute: 600, endMinute: 660, category: "TECHNICAL", clientMessage: null, isActive: true },
        ]);
        (prisma.salonHoliday.findMany as any).mockResolvedValue([{ id: "h1", date: "12-25", name: "BN", isClosed: true, createdAt: new Date() }]);
        const rules = await getSalonRules();
        expect(prisma.timeSlotBlock.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { scope: "SALON" } }));
        expect(rules.blockedSlots[0]).toMatchObject({ id: "b1", reason: "Serwis", daysOfWeek: null });
        expect(rules.holidays).toEqual([{ id: "h1", date: "12-25", name: "BN", isClosed: true }]);
    });

    it("limity VIP tylko z MembershipBenefitQuota; brak wiersza = 0 darmowych wizyt", () => {
        expect(resolvePlanQuota({ benefitQuotas: [{ serviceId: "svc", fullServicesCount: 5, refreshServicesCount: 0 }, { serviceId: null, fullServicesCount: 2, refreshServicesCount: 1 }] }))
            .toEqual({ fullServicesCount: 2, refreshServicesCount: 1 });
        expect(resolvePlanQuota({ benefitQuotas: [] })).toEqual({ fullServicesCount: 0, refreshServicesCount: 0 });
    });
});
