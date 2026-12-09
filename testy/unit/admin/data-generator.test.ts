import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { getFilteredNavItems } from "@/lib/admin/nav";

describe("Generator danych tylko w trybie deweloperskim", () => {
    it("pozycja nawigacji ukryta poza dev", () => {
        const base = { id: "a", email: "", firstName: "", lastName: "", fullName: "", role: "ADMIN", isBlocked: false, isArchived: false, customPermissions: [], staffRole: null };
        const admin = base as never;
        const staff = { ...base, role: "STAFF" } as never;
        expect(getFilteredNavItems({ user: admin, isDev: false }).some((i) => i.href === "/admin/generator")).toBe(false);
        expect(getFilteredNavItems({ user: staff, isDev: true }).some((i) => i.href === "/admin/generator")).toBe(false);
        expect(getFilteredNavItems({ user: admin, isDev: true }).some((i) => i.href === "/admin/generator")).toBe(true);
    });
});
