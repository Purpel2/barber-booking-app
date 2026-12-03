import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { getFilteredNavItems } from "@/lib/admin/nav";

describe("Generator danych tylko w trybie deweloperskim", () => {
    it("pozycja nawigacji ukryta poza dev", () => {
        const admin = { id: "a", email: "", firstName: "", lastName: "", fullName: "", role: "ADMIN", isBlocked: false, isArchived: false, customPermissions: [], staffRole: null } as never;
        expect(getFilteredNavItems({ user: admin, isDev: false }).some((i) => i.href === "/admin/generator")).toBe(false);
        expect(getFilteredNavItems({ user: admin, isDev: true }).some((i) => i.href === "/admin/generator")).toBe(true);
    });
});
