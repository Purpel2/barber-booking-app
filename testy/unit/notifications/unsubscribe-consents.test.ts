/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        rateLimitEvent: { deleteMany: vi.fn(), findMany: vi.fn(), create: vi.fn() },
        contactInquiry: { create: vi.fn(async () => ({ number: 7 })) },
        reservation: { findUnique: vi.fn() },
        review: { findUnique: vi.fn(), create: vi.fn() },
        user: { findUnique: vi.fn(), update: vi.fn() },
        staffRole: { findUnique: vi.fn() },
        staffInvitation: { updateMany: vi.fn(), create: vi.fn() },
        notificationDeliveryLog: { create: vi.fn().mockResolvedValue({}) },
        salonSettings: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    db.$executeRaw = vi.fn().mockResolvedValue(0);
    db.$transaction = vi.fn(async (ops: any) => (Array.isArray(ops) ? Promise.all(ops) : ops(db)));
    const headerMap = new Map<string, string>();
    return { db, headerMap };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("next/headers", () => ({ headers: async () => ({ get: (k: string) => h.headerMap.get(k.toLowerCase()) ?? null }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/notifications/email-dispatcher", () => ({ sendEmail: vi.fn().mockResolvedValue({ success: true, provider: "RESEND", messageId: "em_1" }) }));
vi.mock("@/lib/settings/public-settings", () => ({ getPublicSalonProfile: vi.fn().mockResolvedValue(null) }));
vi.mock("@/utils/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }) }));
vi.mock("@/lib/auth/permissions", () => ({ assertPermission: vi.fn().mockResolvedValue({ id: "admin1", fullName: "Anna Admin" }) }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: vi.fn().mockResolvedValue(undefined) }));

import { updateConsentByToken } from "@/lib/marketing/audiences";

beforeEach(() => {
    vi.clearAllMocks();
    h.headerMap.clear();
    h.db.rateLimitEvent.findMany.mockResolvedValue([]);
});

describe("Zgody z linku rezygnacji", () => {
    it("wyłączenie e-maila = pełna rezygnacja; ponowne włączenie zapisuje zgodę", async () => {
        h.db.user.findUnique.mockResolvedValue({ id: "u1", marketingEmailConsent: true });
        await updateConsentByToken("tok", { email: false });
        expect(h.db.user.update.mock.calls.at(-1)[0].data).toMatchObject({ marketingEmailConsent: false });
        expect(h.db.user.update.mock.calls.at(-1)[0].data.marketingOptOutAt).toBeInstanceOf(Date);

        h.db.user.findUnique.mockResolvedValue({ id: "u1", marketingEmailConsent: false });
        await updateConsentByToken("tok", { email: true });
        expect(h.db.user.update.mock.calls.at(-1)[0].data).toMatchObject({ marketingEmailConsent: true, marketingConsentSource: "UNSUBSCRIBE_PAGE" });
    });
});
