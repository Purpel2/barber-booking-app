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
import { sendContactMessage } from "@/app/(site)/contact/actions";

const valid = { name: "Jan Kowalski", email: "Jan@Example.pl", phone: "+48 500 600 700", subject: "Pytanie o wizytę", message: "Czy macie wolny termin w sobotę?" };
const human = () => ({ ...valid, website: "", startedAt: Date.now() - 10_000 });

beforeEach(() => {
    vi.clearAllMocks();
    h.headerMap.clear();
    h.db.rateLimitEvent.findMany.mockResolvedValue([]);
});

describe("Formularz kontaktowy", () => {
    it("honeypot i zbyt szybkie wysłanie: udawany sukces, nic nie zapisane", async () => {
        expect((await sendContactMessage({ ...human(), website: "http://spam" })).success).toBe(true);
        expect((await sendContactMessage({ ...valid, startedAt: Date.now() - 500 })).success).toBe(true);
        expect(h.db.contactInquiry.create).not.toHaveBeenCalled();
        expect(sendEmail).not.toHaveBeenCalled();
    });

    it("limity pól i format telefonu", async () => {
        expect((await sendContactMessage({ ...human(), name: "x".repeat(81) })).success).toBe(false);
        expect((await sendContactMessage({ ...human(), subject: "x".repeat(121) })).success).toBe(false);
        expect((await sendContactMessage({ ...human(), message: "x".repeat(2001) })).success).toBe(false);
        expect((await sendContactMessage({ ...human(), phone: "zadzwoń" })).success).toBe(false);
        expect(h.db.contactInquiry.create).not.toHaveBeenCalled();
    });

    it("zapis + automatyczne potwierdzenie „Otrzymaliśmy Twoją wiadomość”", async () => {
        h.headerMap.set("x-forwarded-for", "83.1.2.3");
        const res = await sendContactMessage(human());
        expect(res.success).toBe(true);
        expect(h.db.contactInquiry.create).toHaveBeenCalledWith({ data: expect.objectContaining({ email: "jan@example.pl", status: "NEW" }), select: { number: true } });
        expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "jan@example.pl", subject: expect.stringContaining("Otrzymaliśmy Twoją wiadomość [#0007]") }));
        const key = h.db.rateLimitEvent.create.mock.calls[0][0].data.key;
        expect(key).toMatch(/^[a-f0-9]{64}$/);
        expect(key).not.toContain("83.1.2.3");
    });

    it("6. wiadomość w ciągu godziny z tego samego IP jest odrzucana", async () => {
        h.db.rateLimitEvent.findMany.mockResolvedValueOnce(Array.from({ length: 5 }, () => ({ createdAt: new Date(Date.now() - 600_000) })));
        const res = await sendContactMessage(human());
        expect(res).toMatchObject({ success: false, message: expect.stringContaining("Spróbuj ponownie za") });
        expect(h.db.contactInquiry.create).not.toHaveBeenCalled();
    });
});
