/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
    db: {
        userSubscription: { findMany: vi.fn(), findFirst: vi.fn() },
        notification: { findMany: vi.fn(), create: vi.fn() },
        user: { findUnique: vi.fn() },
    } as any,
    balance: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/membership/subscription-benefits", () => ({ getSubscriptionBenefitBalance: h.balance }));
vi.mock("@/lib/finance/staff-alerts", () => ({ notifyAdmins: vi.fn().mockResolvedValue(0) }));
vi.mock("@/lib/notifications/email-dispatcher", () => ({ sendEmail: vi.fn().mockResolvedValue({ success: true }) }));
vi.mock("@/lib/settings/public-settings", () => ({ getPublicSalonProfile: vi.fn().mockResolvedValue(null) }));

import { processVipReminders, vipPoolText, VIP_ENDING_TITLE, VIP_UNUSED_TITLE } from "@/lib/membership/vip-notifications";

const now = new Date("2026-12-10T10:00:00Z");
const sub = (over: any = {}) => ({
    id: "s1",
    userId: "u1",
    status: "ACTIVE",
    cancelAtPeriodEnd: false,
    expiresAt: new Date("2026-12-12T10:00:00Z"),
    currentPeriodStart: new Date("2026-11-12T10:00:00Z"),
    plan: { name: "Premium" },
    ...over,
});

beforeEach(() => {
    vi.clearAllMocks();
    h.db.user.findUnique.mockResolvedValue({ email: "k@x.pl" });
    h.db.notification.findMany.mockResolvedValue([]);
});

describe("Powiadomienia Klubu VIP", () => {
    it("opis puli", () => {
        expect(vipPoolText(2, 1)).toBe("2 wizyty i 1 odświeżenie");
        expect(vipPoolText(1, 0)).toBe("1 wizyta");
        expect(vipPoolText(0, 3)).toBe("3 odświeżenia");
        expect(vipPoolText(0, 0)).toBe("0 wizyt");
    });

    it("przed końcem okresu: przypomnienie o końcu pakietu bez odnowienia i o niewykorzystanych wizytach", async () => {
        h.db.userSubscription.findMany.mockResolvedValue([sub({ cancelAtPeriodEnd: true })]);
        h.balance.mockResolvedValue({ fullServicesRemaining: 2, refreshServicesRemaining: 0 });
        expect(await processVipReminders(now)).toEqual({ ending: 1, unused: 1 });
        expect(h.db.notification.create.mock.calls.map((c: any[]) => c[0].data.title)).toEqual([VIP_ENDING_TITLE, VIP_UNUSED_TITLE]);
    });

    it("pakiet odnawiany z wykorzystaną pulą: bez przypomnień", async () => {
        h.db.userSubscription.findMany.mockResolvedValue([sub()]);
        h.balance.mockResolvedValue({ fullServicesRemaining: 0, refreshServicesRemaining: 0 });
        expect(await processVipReminders(now)).toEqual({ ending: 0, unused: 0 });
        expect(h.db.notification.create).not.toHaveBeenCalled();
    });

    it("raz na okres: wysłane już przypomnienia się nie powtarzają", async () => {
        h.db.userSubscription.findMany.mockResolvedValue([sub({ cancelAtPeriodEnd: true })]);
        h.db.notification.findMany.mockResolvedValue([{ title: VIP_ENDING_TITLE }, { title: VIP_UNUSED_TITLE }]);
        h.balance.mockResolvedValue({ fullServicesRemaining: 2, refreshServicesRemaining: 0 });
        expect(await processVipReminders(now)).toEqual({ ending: 0, unused: 0 });
        expect(h.db.notification.create).not.toHaveBeenCalled();
    });
});
