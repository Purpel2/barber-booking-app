/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
    cookie: { value: undefined as string | undefined },
    db: { barber: { findFirst: vi.fn() } } as any,
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (h.cookie.value ? { value: h.cookie.value } : undefined) }) }));
vi.mock("@/lib/prisma", () => ({ prisma: h.db }));

import { canPreviewOtherChairs, resolvePreviewBarber } from "@/lib/staff/preview-barber-server";

beforeEach(() => {
    vi.clearAllMocks();
    h.cookie.value = undefined;
});

describe("Podgląd fotela wybranego barbera", () => {
    it("bez zapamiętanego wyboru — pierwszy aktywny barber", async () => {
        h.db.barber.findFirst.mockResolvedValueOnce({ id: "b-adam", name: "Adam" });
        expect(await resolvePreviewBarber()).toEqual({ id: "b-adam", name: "Adam" });
        expect(h.db.barber.findFirst).toHaveBeenCalledWith({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
    });
    it("zapamiętany barber z urządzenia ma pierwszeństwo", async () => {
        h.cookie.value = "b-kuba";
        h.db.barber.findFirst.mockResolvedValueOnce({ id: "b-kuba", name: "Kuba" });
        expect(await resolvePreviewBarber()).toEqual({ id: "b-kuba", name: "Kuba" });
        expect(h.db.barber.findFirst).toHaveBeenCalledTimes(1);
        expect(h.db.barber.findFirst).toHaveBeenCalledWith({ where: { id: "b-kuba", isActive: true }, select: { id: true, name: true } });
    });
    it("zapamiętany barber nieaktywny — wraca do pierwszego aktywnego", async () => {
        h.cookie.value = "b-old";
        h.db.barber.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "b-adam", name: "Adam" });
        expect(await resolvePreviewBarber()).toEqual({ id: "b-adam", name: "Adam" });
    });
    it("kto ogląda cudze fotele: admin i recepcja bez profilu barbera; barber — nie", () => {
        expect(canPreviewOtherChairs({ role: "ADMIN", barber: null, customPermissions: [] } as any)).toBe(true);
        expect(canPreviewOtherChairs({ role: "STAFF", barber: null, customPermissions: ["MANAGE_APPOINTMENTS"], staffRole: null } as any)).toBe(true);
        expect(canPreviewOtherChairs({ role: "STAFF", barber: { id: "b1" }, customPermissions: ["MANAGE_APPOINTMENTS"], staffRole: null } as any)).toBe(false);
    });
});
