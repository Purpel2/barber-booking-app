/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        user: { updateMany: vi.fn(), findUnique: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
        userSubscription: { updateMany: vi.fn(), findUnique: vi.fn() },
        transaction: { updateMany: vi.fn(), findFirst: vi.fn() },
        timeOffRequest: { findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn(), findMany: vi.fn(), create: vi.fn() },
        notification: { create: vi.fn(), createMany: vi.fn() },
        reservation: { findMany: vi.fn() },
        auditLog: { create: vi.fn() },
    };
    db.$transaction = vi.fn(async () => {
        throw new Error("lock timeout");
    });
    const admin = { id: "admin_1", role: "ADMIN", fullName: "Admin", customPermissions: [] };
    const supabase = { auth: { getUser: vi.fn() } };
    const portalCreate = vi.fn();
    const exceptions = { preview: vi.fn(), save: vi.fn() };
    return { db, admin, supabase, portalCreate, exceptions };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => ({ get: () => null }) }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn(async () => h.supabase) }));
vi.mock("@/lib/stripe", () => ({ stripe: { billingPortal: { sessions: { create: h.portalCreate } }, refunds: { create: vi.fn() } } }));
vi.mock("@/lib/auth/permissions", () => ({
    assertPermission: vi.fn(async () => h.admin),
    assertStaffOrAdmin: vi.fn(async () => h.admin),
    assertAdmin: vi.fn(async () => h.admin),
}));
vi.mock("@/app/admin/staff/exception-actions", () => ({
    previewScheduleExceptionAction: h.exceptions.preview,
    saveScheduleExceptionAction: h.exceptions.save,
}));

import { linkStripeCustomer, recordChargeReceipt, recordInvoicePaid } from "@/lib/finance/stripe-documents";
import { createBillingPortalSessionAction } from "@/app/(site)/profile/billing/actions";

beforeEach(() => {
    vi.clearAllMocks();
    h.db.user.findMany.mockResolvedValue([]);
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
});

describe("Dokumenty i klient Stripe", () => {
    it("linkStripeCustomer nie nadpisuje istniejącego klienta", async () => {
        h.db.user.updateMany.mockResolvedValue({ count: 1 });
        await linkStripeCustomer("u1", { id: "cus_1" });
        expect(h.db.user.updateMany).toHaveBeenCalledWith({ where: { id: "u1", stripeCustomerId: null }, data: { stripeCustomerId: "cus_1" } });
        await linkStripeCustomer(null, "cus_1");
        await linkStripeCustomer("u1", null);
        expect(h.db.user.updateMany).toHaveBeenCalledTimes(1);
    });
    it("invoice.paid zapisuje hosted_invoice_url i datę opłacenia", async () => {
        h.db.userSubscription.updateMany.mockResolvedValue({ count: 1 });
        h.db.userSubscription.findUnique.mockResolvedValue({ userId: "u1" });
        h.db.user.updateMany.mockResolvedValue({ count: 0 });
        await recordInvoicePaid({ hosted_invoice_url: "https://invoice.stripe.com/i/1", customer: "cus_1", status_transitions: { paid_at: 1_800_000_000 } } as any, "sub_1");
        expect(h.db.userSubscription.updateMany).toHaveBeenCalledWith({
            where: { stripeSubscriptionId: "sub_1" },
            data: { lastInvoiceUrl: "https://invoice.stripe.com/i/1", lastInvoiceAt: new Date(1_800_000_000_000) },
        });
        expect(h.db.user.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { stripeCustomerId: "cus_1" } }));
    });
    it("charge.succeeded uzupełnia receiptUrl tylko gdy pusty", async () => {
        await recordChargeReceipt({ payment_intent: "pi_1", receipt_url: "https://pay.stripe.com/receipts/1" } as any);
        expect(h.db.transaction.updateMany).toHaveBeenCalledWith({ where: { stripePaymentIntentId: "pi_1", receiptUrl: null }, data: { receiptUrl: "https://pay.stripe.com/receipts/1" } });
        await recordChargeReceipt({ payment_intent: "pi_2", receipt_url: null } as any);
        expect(h.db.transaction.updateMany).toHaveBeenCalledTimes(1);
    });
    it("Customer Portal: wymaga logowania i zapisanego klienta Stripe", async () => {
        h.supabase.auth.getUser.mockResolvedValue({ data: { user: null } });
        expect(await createBillingPortalSessionAction()).toEqual({ error: expect.stringContaining("zalogowany") });

        h.supabase.auth.getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
        h.db.user.findUnique.mockResolvedValue({ stripeCustomerId: null });
        expect(await createBillingPortalSessionAction()).toEqual({ error: expect.stringContaining("pierwszej płatności") });

        h.db.user.findUnique.mockResolvedValue({ stripeCustomerId: "cus_9" });
        h.portalCreate.mockResolvedValue({ url: "https://billing.stripe.com/p/session/x" });
        expect(await createBillingPortalSessionAction()).toEqual({ url: "https://billing.stripe.com/p/session/x" });
        expect(h.portalCreate).toHaveBeenCalledWith(expect.objectContaining({ customer: "cus_9", locale: "pl", return_url: expect.stringMatching(/\/profile\/billing$/) }));
    });
});
