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

import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { createStaffInvitationAction } from "@/app/admin/staff/actions";

beforeEach(() => {
    vi.clearAllMocks();
    h.headerMap.clear();
    h.db.rateLimitEvent.findMany.mockResolvedValue([]);
});

describe("Zaproszenie pracownika e-mailem", () => {
    it("wysyła e-mail z linkiem z NEXT_PUBLIC_APP_URL (nie z nagłówka przeglądarki) i zwraca status", async () => {
        vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://freshcut.pl");
        h.db.staffRole.findUnique.mockResolvedValue({ id: "role1", name: "Barber" });
        h.db.staffInvitation.updateMany.mockResolvedValue({ count: 0 });
        h.db.staffInvitation.create.mockImplementation(async ({ data }: any) => ({ id: "inv1", status: "PENDING", createdAt: new Date(), ...data }));
        const res: any = await createStaffInvitationAction({ email: "nowy@x.pl", roleId: "role1", origin: "https://evil.example" });
        expect(res.success).toBe(true);
        expect(res.invite.inviteLink.startsWith("https://freshcut.pl/register?invite=")).toBe(true);
        expect(res.emailStatus).toBe("SENT");
        expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "nowy@x.pl", html: expect.stringContaining(res.invite.inviteLink.replace(/&/g, "&amp;")) }));
        expect(h.db.notificationDeliveryLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ channel: "EMAIL_STAFF_INVITE", status: "SENT" }) });
        vi.unstubAllEnvs();
    });
});
