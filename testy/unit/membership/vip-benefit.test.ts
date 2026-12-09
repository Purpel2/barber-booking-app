/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        reservation: { findUnique: vi.fn(), update: vi.fn() },
        reservationService: { update: vi.fn() },
        subscriptionUsage: { create: vi.fn(), deleteMany: vi.fn() },
        userSubscription: { findFirst: vi.fn() },
        contactInquiry: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
        inquiryMessage: { create: vi.fn() },
        user: { findUnique: vi.fn() },
    };
    db.$executeRaw = vi.fn(async () => 1);
    db.$transaction = vi.fn(async (arg: any) => (Array.isArray(arg) ? Promise.all(arg) : arg(db)));
    return { db, actor: { current: { id: "u_admin", role: "ADMIN", customPermissions: [] } as any }, audit: vi.fn(), authUser: { current: { id: "u1" } as { id: string } | null }, rate: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 })) };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn(async () => h.actor.current) }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: h.audit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db/locks", async (orig) => ({ ...(await orig<any>()), withAdvisoryLock: async (_k: string, fn: any) => fn(h.db) }));
vi.mock("@/utils/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.authUser.current } }) } }) }));
vi.mock("@/lib/security/rate-limit", () => ({ consumeRateLimit: h.rate, rateLimitKey: (...p: string[]) => p.join(":") }));

import { pickCoveredLine, pickVipCoverage, vipCoverageForService, type VipLine } from "@/lib/membership/vip-benefit";
import { quoteBooking } from "@/lib/pricing/booking-quote";
import { applyVipBenefitAction, revertVipBenefitAction } from "@/app/admin/calendar/vip-actions";

beforeEach(() => {
    vi.clearAllMocks();
    h.authUser.current = { id: "u1" };
    h.actor.current = { id: "u_admin", role: "ADMIN", customPermissions: [] };
});

describe("Klub VIP: wizyta bazowa albo „Szybkie odświeżenie” z panelu", () => {
    const cut: VipLine = { id: "l1", name: "Strzyżenie", price: 90, isAddon: false, isVipRefresh: false };
    const beard: VipLine = { id: "l2", name: "Broda", price: 40, isAddon: true, isVipRefresh: false };
    const refresh: VipLine = { id: "l3", name: "Szybkie odświeżenie", price: 50, isAddon: false, isVipRefresh: true };

    it("wizyta z usługą główną zdejmuje pełną wizytę i pokrywa najdroższą usługę główną (dodatki płatne)", () => {
        expect(pickVipCoverage([beard, cut], { fullServicesRemaining: 1, refreshServicesRemaining: 1 })).toEqual({ ok: true, type: "FULL_SERVICE", line: cut, fallbackToFull: false, overLimit: false });
    });
    it("samo odświeżenie zdejmuje odświeżenie; bez odświeżeń – pełną wizytę", () => {
        expect(pickVipCoverage([refresh], { fullServicesRemaining: 1, refreshServicesRemaining: 1 })).toMatchObject({ ok: true, type: "REFRESH_SERVICE", line: refresh });
        expect(pickVipCoverage([refresh], { fullServicesRemaining: 1, refreshServicesRemaining: 0 })).toMatchObject({ ok: true, type: "FULL_SERVICE", fallbackToFull: true });
        expect(pickVipCoverage([refresh], { fullServicesRemaining: 0, refreshServicesRemaining: 0 }).ok).toBe(false);
    });
    it("usługa nieobjęta pakietem jest pomijana; same nieobjęte usługi – błąd", () => {
        const color: VipLine = { id: "l4", name: "Koloryzacja", price: 200, isAddon: false, isVipRefresh: false, vipExcluded: true };
        expect(pickVipCoverage([color, cut], { fullServicesRemaining: 1, refreshServicesRemaining: 0 })).toMatchObject({ ok: true, type: "FULL_SERVICE", line: cut });
        expect(pickVipCoverage([color, beard], { fullServicesRemaining: 1, refreshServicesRemaining: 1 })).toEqual({ ok: false, error: "Wybrane usługi nie są objęte pakietem VIP.", reason: "EXCLUDED" });
    });
    it("limit wizyt wykorzystany – błąd z powodem", () => {
        expect(pickVipCoverage([cut], { fullServicesRemaining: 0, refreshServicesRemaining: 3 })).toEqual({ ok: false, error: "Wizyty z pakietu na ten miesiąc są już wykorzystane.", reason: "LIMIT" });
    });
    it("ponad limit (wymuszenie): typ wg usługi, oznaczone overLimit", () => {
        expect(pickVipCoverage([cut], { fullServicesRemaining: 0, refreshServicesRemaining: 0 }, { allowOverLimit: true })).toMatchObject({ ok: true, type: "FULL_SERVICE", overLimit: true });
        expect(pickVipCoverage([refresh], { fullServicesRemaining: 0, refreshServicesRemaining: 0 }, { allowOverLimit: true })).toMatchObject({ ok: true, type: "REFRESH_SERVICE", overLimit: true });
        expect(pickVipCoverage([cut], { fullServicesRemaining: 1, refreshServicesRemaining: 0 }, { allowOverLimit: true })).toMatchObject({ overLimit: false });
    });

    const visit = (over: any = {}) => ({
        id: "r1",
        userId: "c1",
        status: "CONFIRMED",
        paymentMethod: "ON_SITE",
        paymentStatus: "PENDING",
        transaction: null,
        subscriptionUsage: null,
        services: [
            { id: "l1", priceAtBooking: 90, listPrice: 100, discountAmount: 10, service: { name: "Strzyżenie", isAddon: false, isVipRefresh: false } },
            { id: "l2", priceAtBooking: 40, listPrice: 40, discountAmount: 0, service: { name: "Broda", isAddon: true, isVipRefresh: false } },
        ],
        ...over,
    });
    const activeSub = { id: "sub1", plan: { id: "p1", name: "VIP", benefitQuotas: [{ serviceId: null, fullServicesCount: 2, refreshServicesCount: 1 }] }, usages: [], currentPeriodStart: new Date("2026-11-01"), expiresAt: new Date("2099-01-01"), bonusVisits: 0 };

    it("applyVipBenefitAction: zeruje usługę bazową, przelicza sumę, zapisuje zużycie", async () => {
        h.db.reservation.findUnique.mockResolvedValue(visit());
        h.db.userSubscription.findFirst.mockResolvedValue(activeSub);
        h.db.subscriptionUsage.create.mockResolvedValue({ id: "use1" });
        const res = await applyVipBenefitAction("r1");
        expect(res).toEqual({ success: true, type: "FULL_SERVICE" });
        expect(h.db.reservationService.update).toHaveBeenCalledWith({ where: { id: "l1" }, data: { priceAtBooking: 0 } });
        expect(h.db.reservation.update).toHaveBeenCalledWith({ where: { id: "r1" }, data: { totalPrice: 40 } });
        expect(h.db.subscriptionUsage.create).toHaveBeenCalledWith({ data: { subscriptionId: "sub1", reservationId: "r1", benefitType: "FULL_SERVICE" } });
    });
    it("applyVipBenefitAction: wizyta rozliczona w kasie albo już z pakietu – odmowa", async () => {
        h.db.reservation.findUnique.mockResolvedValue(visit({ transaction: { id: "t1", paymentMethod: "ON_SITE" } }));
        expect((await applyVipBenefitAction("r1")).error).toMatch(/rozliczona w kasie/);
        h.db.reservation.findUnique.mockResolvedValue(visit({ subscriptionUsage: { id: "u", benefitType: "FULL_SERVICE" } }));
        expect((await applyVipBenefitAction("r1")).error).toMatch(/już rozliczona z pakietu/);
        expect(h.db.subscriptionUsage.create).not.toHaveBeenCalled();
    });
    const exhaustedSub = { ...activeSub, usages: [{ benefitType: "FULL_SERVICE", usedAt: new Date("2026-11-10") }, { benefitType: "FULL_SERVICE", usedAt: new Date("2026-11-12") }] };

    it("limit wyczerpany: bez wymuszenia odmowa; wymuszenie bez uprawnienia – odmowa", async () => {
        h.db.reservation.findUnique.mockResolvedValue(visit());
        h.db.userSubscription.findFirst.mockResolvedValue(exhaustedSub);
        expect((await applyVipBenefitAction("r1")).error).toMatch(/z pakietu na ten miesiąc są już wykorzystane/);
        h.actor.current = { id: "u_rec", role: "STAFF", customPermissions: ["MANAGE_APPOINTMENTS"], staffRole: null };
        expect((await applyVipBenefitAction("r1", { overLimit: true, reason: "reklamacja klienta" })).error).toMatch(/uprawnienia kierownika/);
        expect(h.db.subscriptionUsage.create).not.toHaveBeenCalled();
    });
    it("wymuszenie ponad limit: wymaga powodu, zapisuje zużycie i audyt VIP_BENEFIT_OVER_LIMIT z powodem", async () => {
        h.db.reservation.findUnique.mockResolvedValue(visit());
        h.db.userSubscription.findFirst.mockResolvedValue(exhaustedSub);
        h.db.subscriptionUsage.create.mockResolvedValue({ id: "use9" });
        expect((await applyVipBenefitAction("r1", { overLimit: true, reason: "ok" })).error).toMatch(/min. 5 znaków/);
        expect(await applyVipBenefitAction("r1", { overLimit: true, reason: "  decyzja   właściciela " })).toEqual({ success: true, type: "FULL_SERVICE" });
        expect(h.db.reservationService.update).toHaveBeenCalledWith({ where: { id: "l1" }, data: { priceAtBooking: 0 } });
        expect(h.audit).toHaveBeenCalledWith(
            expect.objectContaining({ action: "VIP_BENEFIT_OVER_LIMIT", reason: "decyzja właściciela", newValues: expect.objectContaining({ overLimit: true, fullUsed: 2, fullTotal: 2 }) })
        );
    });
    it("wizyta opłacona (PAID) – pakietu nie można zastosować", async () => {
        h.db.reservation.findUnique.mockResolvedValue(visit({ paymentStatus: "PAID" }));
        h.db.userSubscription.findFirst.mockResolvedValue(activeSub);
        expect((await applyVipBenefitAction("r1")).error).toMatch(/już opłacona/);
        expect(h.db.subscriptionUsage.create).not.toHaveBeenCalled();
    });
    it("rozliczenie blokuje saldo pakietu, potem wizytę (dwie blokady w jednej transakcji)", async () => {
        h.db.reservation.findUnique.mockResolvedValue(visit());
        h.db.userSubscription.findFirst.mockResolvedValue(activeSub);
        h.db.subscriptionUsage.create.mockResolvedValue({ id: "use2" });
        await applyVipBenefitAction("r1");
        const keys = h.db.$executeRaw.mock.calls.map((c: any[]) => c.slice(1).join(""));
        expect(keys).toEqual(["vip_sub:sub1", "vip_benefit:r1"]);
        expect(h.db.$transaction).toHaveBeenCalledTimes(1);
    });
    it("rezerwacja online: pakiet pokrywa usługę główną, dodatki płatne", () => {
        const q = quoteBooking({
            services: [
                { id: "cut", name: "Strzyżenie", category: "HAIR", price: 90, duration: 45, bufferTime: 15 },
                { id: "beard", name: "Broda", category: "BEARD", price: 40, duration: 20, bufferTime: 10, isAddon: true },
            ],
            promotions: [],
            startTime: new Date("2026-12-02T10:00:00+01:00"),
            vipFreeVisit: true,
        });
        expect(q.vipCoveredServiceId).toBe("cut");
        expect(q.lines.map((l) => l.finalPrice)).toEqual([0, 40]);
        expect(q.totalPrice).toBe(40);
        expect(pickCoveredLine([{ price: 50, isAddon: false, isVipRefresh: true }, { price: 20, isAddon: false, isVipRefresh: false }])).toMatchObject({ price: 20 });
    });

    it("revertVipBenefitAction: przywraca cenę po promocji (cena katalogowa − rabat) i zwraca wejście", async () => {
        h.db.reservation.findUnique.mockResolvedValue(
            visit({
                subscriptionUsage: { id: "u", benefitType: "FULL_SERVICE" },
                services: [
                    { id: "l1", priceAtBooking: 0, listPrice: 100, discountAmount: 10, service: { name: "Strzyżenie", isAddon: false, isVipRefresh: false } },
                    { id: "l2", priceAtBooking: 40, listPrice: 40, discountAmount: 0, service: { name: "Broda", isAddon: true, isVipRefresh: false } },
                ],
            })
        );
        expect(await revertVipBenefitAction("r1")).toEqual({ success: true });
        expect(h.db.reservationService.update).toHaveBeenCalledWith({ where: { id: "l1" }, data: { priceAtBooking: 90 } });
        expect(h.db.reservation.update).toHaveBeenCalledWith({ where: { id: "r1" }, data: { totalPrice: 130 } });
        expect(h.db.subscriptionUsage.deleteMany).toHaveBeenCalledWith({ where: { reservationId: "r1" } });
    });
});

describe("Cennik: podgląd usług z pakietu", () => {
    const main = { isAddon: false, isVipRefresh: false, vipExcluded: false };
    const refresh = { isAddon: false, isVipRefresh: true, vipExcluded: false };
    it("usługa główna tylko przy wolnych wizytach; odświeżenie spada na pulę wizyt", () => {
        expect(vipCoverageForService(main, { fullServicesRemaining: 1, refreshServicesRemaining: 0 })).toBe("FULL_SERVICE");
        expect(vipCoverageForService(main, { fullServicesRemaining: 0, refreshServicesRemaining: 2 })).toBeNull();
        expect(vipCoverageForService(refresh, { fullServicesRemaining: 0, refreshServicesRemaining: 2 })).toBe("REFRESH_SERVICE");
        expect(vipCoverageForService(refresh, { fullServicesRemaining: 1, refreshServicesRemaining: 0 })).toBe("FULL_SERVICE");
        expect(vipCoverageForService(refresh, { fullServicesRemaining: 0, refreshServicesRemaining: 0 })).toBeNull();
    });
    it("dodatki i usługi nieobjęte pakietem bez etykiety", () => {
        expect(vipCoverageForService({ ...main, isAddon: true }, { fullServicesRemaining: 3, refreshServicesRemaining: 3 })).toBeNull();
        expect(vipCoverageForService({ ...main, vipExcluded: true }, { fullServicesRemaining: 3, refreshServicesRemaining: 3 })).toBeNull();
    });
});
