/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const supabase: any = {
        auth: {
            signUp: vi.fn(),
            signOut: vi.fn().mockResolvedValue({}),
            getUser: vi.fn(),
            signInWithPassword: vi.fn(),
            updateUser: vi.fn().mockResolvedValue({ error: null }),
        },
    };
    const adminAuth = { deleteUser: vi.fn().mockResolvedValue({ error: null }) };
    const db: any = {
        user: { create: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
        staffInvitation: { findFirst: vi.fn(), updateMany: vi.fn() },
        auditLog: { create: vi.fn() },
    };
    db.$transaction = vi.fn(async (cb: any) => cb(db));
    const headerMap = new Map<string, string>();
    return { supabase, adminAuth, db, headerMap };
});

vi.mock("@/lib/security/rate-limit", () => ({ checkRateLimits: vi.fn().mockResolvedValue(null), clientIp: vi.fn().mockResolvedValue("203.0.113.7"), consumeRateLimit: vi.fn().mockResolvedValue({ allowed: true, remaining: 9, retryAfterSeconds: 0 }), rateLimitKey: (s: string, v: string) => `${s}:${v}` }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn(async () => h.supabase) }));
vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => ({ auth: { admin: h.adminAuth } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => ({ get: (k: string) => h.headerMap.get(k.toLowerCase()) ?? null }) }));
vi.mock("@/lib/stripe", () => ({ stripe: { refunds: { create: vi.fn().mockResolvedValue({ id: "re_1" }) }, checkout: { sessions: { retrieve: vi.fn() } } } }));

import { issueStripeRefund } from "@/lib/finance/refund-actions";
import { stripe } from "@/lib/stripe";

beforeEach(() => {
    vi.clearAllMocks();
    h.headerMap.clear();
});

describe("Zwrot w Stripe po zapisanym PaymentIntent", () => {
    it("kolumna ma pierwszeństwo przed notatką", async () => {
        vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
        const res = await issueStripeRefund({ transactionId: "tx1", paymentIntentId: "pi_kolumna", legacyNotes: "PI: pi_z_notatki", alreadyRefunded: 0, amount: 50 });
        expect(res).toEqual({ refundId: "re_1", paymentIntentId: "pi_kolumna" });
        expect(stripe.refunds.create).toHaveBeenCalledWith(expect.objectContaining({ payment_intent: "pi_kolumna", amount: 5000 }), { idempotencyKey: "refund:tx1:0:5000" });
    });

    it("stare wpisy: notatka jako fallback; brak obu → błąd", async () => {
        vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
        vi.spyOn(console, "warn").mockImplementation(() => {});
        expect(await issueStripeRefund({ transactionId: "tx2", paymentIntentId: null, legacyNotes: "Stripe PI: pi_legacy123", alreadyRefunded: 10, amount: 5 })).toMatchObject({ paymentIntentId: "pi_legacy123" });
        expect(await issueStripeRefund({ transactionId: "tx3", paymentIntentId: null, legacyNotes: "gotówka", alreadyRefunded: 0, amount: 5 })).toEqual({ error: expect.stringContaining("PaymentIntent") });
        vi.unstubAllEnvs();
    });
});
