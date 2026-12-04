/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
    getUser: vi.fn(),
    findUnique: vi.fn(),
    redirect: vi.fn((url: string) => {
        throw new Error(`NEXT_REDIRECT:${url}`);
    }),
}));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: (fn: any) => fn }));
vi.mock("@/utils/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: h.getUser } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: h.findUnique } } }));
vi.mock("next/navigation", () => ({ redirect: h.redirect, unstable_rethrow: () => undefined }));

import { assertPermission, requirePagePermission, ForbiddenError } from "@/lib/auth/permissions";

const staff = { id: "s1", role: "STAFF", isArchived: false, customPermissions: [], staffRole: { permissions: ["VIEW_SALON_CALENDAR"] } };

beforeEach(() => {
    vi.clearAllMocks();
    h.getUser.mockResolvedValue({ data: { user: { id: "s1" } }, error: null });
    h.findUnique.mockResolvedValue(staff);
});

describe("Ochrona stron i akcji uprawnieniami", () => {
    it("assertPermission rzuca ForbiddenError (nie zwykły Error)", async () => {
        await expect(assertPermission("VIEW_FINANCES")).rejects.toBeInstanceOf(ForbiddenError);
        await expect(assertPermission("VIEW_SALON_CALENDAR")).resolves.toMatchObject({ id: "s1" });
    });

    it("requirePagePermission przekierowuje na /admin/brak-dostepu przed pobraniem danych strony", async () => {
        await expect(requirePagePermission("VIEW_FINANCES", "/admin/transactions")).rejects.toThrow("NEXT_REDIRECT:/admin/brak-dostepu");
        await expect(requirePagePermission("VIEW_SALON_CALENDAR")).resolves.toMatchObject({ id: "s1" });
    });

    it("niezalogowany → logowanie z adresem powrotu", async () => {
        h.getUser.mockResolvedValue({ data: { user: null }, error: null });
        await expect(requirePagePermission("VIEW_FINANCES", "/admin/transactions")).rejects.toThrow("NEXT_REDIRECT:/login?redirect=%2Fadmin%2Ftransactions");
    });
});
