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

import { submitReviewAction } from "@/app/(site)/profile/appointments/actions";

beforeEach(() => {
    vi.clearAllMocks();
    h.headerMap.clear();
    h.db.rateLimitEvent.findMany.mockResolvedValue([]);
});

describe("Opinie tylko po zakończonej wizycie", () => {
    it.each(["NO_SHOW", "CANCELLED", "CONFIRMED"])("status %s → odmowa", async (status) => {
        h.db.reservation.findUnique.mockResolvedValue({ id: "r1", userId: "u1", startTime: new Date(Date.now() - 86_400_000), status, barberId: "b1" });
        const res = await submitReviewAction({ reservationId: "r1", rating: 5 });
        expect(res.success).toBe(false);
        expect(h.db.review.create).not.toHaveBeenCalled();
    });
});
