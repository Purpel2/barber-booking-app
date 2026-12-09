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

import { registerUser } from "@/app/actions/auth";

const form = (o: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) f.set(k, v);
    return f;
};
const validReg = { email: "Nowy@Example.pl", password: "Haslo-E2E-123", confirmPassword: "Haslo-E2E-123", firstName: "Jan", lastName: "Nowak", phonePrefix: "+48", phoneBody: "600 100 200" };

beforeEach(() => {
    vi.clearAllMocks();
    h.headerMap.clear();
});

describe("Rejestracja konta (zapis atomowy)", () => {
    it("odrzuca zły numer i krótkie hasło przed utworzeniem konta", async () => {
        expect(await registerUser(form({ ...validReg, phoneBody: "12345" }))).toEqual({ error: expect.stringContaining("9 cyfr") });
        expect(await registerUser(form({ ...validReg, password: "krotkie", confirmPassword: "krotkie" }))).toEqual({ error: expect.stringContaining("8") });
        expect(h.supabase.auth.signUp).not.toHaveBeenCalled();
    });

    it("zapisuje znormalizowany telefon i metadane; profil w transakcji", async () => {
        h.supabase.auth.signUp.mockResolvedValue({ data: { user: { id: "auth_1", identities: [{}] } }, error: null });
        h.db.user.create.mockResolvedValue({ id: "auth_1" });
        expect(await registerUser(form(validReg))).toEqual({ success: true });
        expect(h.supabase.auth.signUp).toHaveBeenCalledWith(expect.objectContaining({ email: "nowy@example.pl", options: { data: expect.objectContaining({ phoneBody: "600100200" }) } }));
        expect(h.db.user.create).toHaveBeenCalledWith({ data: expect.objectContaining({ id: "auth_1", phonePrefix: "+48", phoneBody: "600100200", role: "USER" }) });
        expect(h.adminAuth.deleteUser).not.toHaveBeenCalled();
    });

    it("błąd zapisu w bazie → usunięcie konta Supabase (bez sierot)", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        h.supabase.auth.signUp.mockResolvedValue({ data: { user: { id: "auth_2", identities: [{}] } }, error: null });
        h.db.user.create.mockRejectedValue(new Error("Unique constraint failed on the fields: (`email`)"));
        const res = await registerUser(form(validReg));
        expect(res).toEqual({ error: expect.stringContaining("już istnieje") });
        expect(h.adminAuth.deleteUser).toHaveBeenCalledWith("auth_2");
    });

    it("istniejący e-mail (Supabase zwraca użytkownika bez tożsamości) – bez tworzenia profilu", async () => {
        h.supabase.auth.signUp.mockResolvedValue({ data: { user: { id: "fake", identities: [] } }, error: null });
        expect(await registerUser(form(validReg))).toEqual({ error: expect.stringContaining("już zarejestrowany") });
        expect(h.db.user.create).not.toHaveBeenCalled();
    });
});
