/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        user: { findUnique: vi.fn(), findMany: vi.fn() },
        notification: { create: vi.fn() },
        contactInquiry: { findMany: vi.fn() },
        reservation: { findMany: vi.fn() },
    };
    return { db, sendEmail: vi.fn(), schedule: vi.fn(), blocked: vi.fn(), actor: { id: "u_admin", role: "ADMIN", customPermissions: [] as string[] } };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/notifications/email-dispatcher", () => ({ sendEmail: h.sendEmail }));
vi.mock("@/lib/marketing/campaign-queue", () => ({ cancelScheduledCampaign: vi.fn(), enqueueCampaign: vi.fn(), processCampaignQueue: vi.fn() }));
vi.mock("@/lib/marketing/audiences", () => ({ canReceive: vi.fn(), loadAudience: vi.fn() }));
vi.mock("@/lib/settings/public-settings", () => ({ getPublicSalonProfile: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn(async () => h.actor) }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/staff/schedules", async (orig) => ({ ...(await orig<any>()), getBarberDailySchedule: h.schedule }));
vi.mock("@/lib/calendar/blocked-slots", async (orig) => ({ ...(await orig<any>()), getBlockedRangesForTarget: h.blocked }));

import { splitSaleRevenue, splitRefund, tipOf, cashShareOfTip, tipsByBarber, isLegacyTipOnly, type TipSource } from "@/lib/finance/tips";
import { calculateTurnover } from "@/lib/finance/transactions";

beforeEach(() => {
    vi.clearAllMocks();
});

describe("Napiwek jako osobna kategoria", () => {
    it("wizyta z napiwkiem: usługa bez napiwku, napiwek osobno, kosmetyki z pozycji", () => {
        expect(splitSaleRevenue({ type: "APPOINTMENT", totalAmount: 150, tipAmount: 20, productItemsTotal: 30, itemsCount: 2 })).toEqual({ service: 100, product: 30, membership: 0, tip: 20 });
    });
    it("TIP i dawna dopłata-napiwek (PRODUCT_SALE bez pozycji, kwota = napiwek) idą do napiwków", () => {
        expect(splitSaleRevenue({ type: "TIP", totalAmount: 15, tipAmount: 15, productItemsTotal: 0, itemsCount: 0 }).tip).toBe(15);
        expect(isLegacyTipOnly({ type: "PRODUCT_SALE", totalAmount: 15, tipAmount: 15, itemsCount: 0 })).toBe(true);
        expect(isLegacyTipOnly({ type: "PRODUCT_SALE", totalAmount: 50, tipAmount: 15, itemsCount: 1 })).toBe(false);
    });
    it("zwrot obciąża kategorię transakcji pierwotnej", () => {
        expect(splitRefund(10, "TIP")).toEqual({ service: 0, product: 0, membership: 0, tip: -10 });
        expect(splitRefund(10, null).service).toBe(-10);
    });
    it("calculateTurnover zwraca tipRevenue i nie liczy napiwku w usługach", () => {
        const t = calculateTurnover([
            { id: "t1", type: "APPOINTMENT", totalAmount: 120, tipAmount: 20, items: [] },
            { id: "t2", type: "TIP", totalAmount: 10, tipAmount: 10, items: [] },
            { id: "t3", type: "PRODUCT_SALE", totalAmount: 5, tipAmount: 5, items: [] },
        ]);
        expect(t.serviceRevenue).toBe(100);
        expect(t.tipRevenue).toBe(35);
        expect(t.totalRevenue).toBe(135);
    });
    it("tipsByBarber: suma i część gotówkowa per barber, malejąco; bez barbera → Salon", () => {
        const base: Pick<TipSource, "itemsCount" | "payments" | "paymentMethod"> = { itemsCount: 0, payments: [], paymentMethod: "CASH" };
        const txs: TipSource[] = [
            { ...base, barberId: "b1", barberName: "Kuba", type: "APPOINTMENT", totalAmount: 100, tipAmount: 10, itemsCount: 1, payments: [{ method: "CASH", amount: 50 }, { method: "CARD", amount: 50 }] },
            { ...base, barberId: "b2", barberName: "Ola", type: "TIP", totalAmount: 30, tipAmount: 30, paymentType: "CASH" },
            { ...base, barberId: null, type: "TIP", totalAmount: 5, tipAmount: 5, paymentType: "CARD" },
            { ...base, barberId: "b1", barberName: "Kuba", type: "REFUND", totalAmount: -10, tipAmount: 0 },
        ];
        expect(tipsByBarber(txs)).toEqual([
            { barberId: "b2", barberName: "Ola", total: 30, cash: 30 },
            { barberId: "b1", barberName: "Kuba", total: 10, cash: 5 },
            { barberId: "SALON", barberName: "Salon", total: 5, cash: 0 },
        ]);
    });
    it("napiwek w wizycie opłaconej online nie jest gotówką w kasetce", () => {
        const tx: TipSource = { barberId: "b1", type: "APPOINTMENT", totalAmount: 100, tipAmount: 10, itemsCount: 1, payments: [], paymentMethod: "ONLINE" };
        expect(tipOf(tx)).toBe(10);
        expect(cashShareOfTip(tx)).toBe(0);
    });
});
