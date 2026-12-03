import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { safeInternalPath } from "@/lib/security/safe-redirect";

describe("Bezpieczne przekierowania", () => {
    it("przepuszcza ścieżki aplikacji z parametrami", () => {
        expect(safeInternalPath("/reservations?barber=b1&date=2026-12-10")).toBe("/reservations?barber=b1&date=2026-12-10");
        expect(safeInternalPath("/admin")).toBe("/admin");
    });
    it("odrzuca adresy zewnętrzne i sztuczki przeglądarek", () => {
        for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "/\\/evil.com", "javascript:alert(1)", "/%2F%2Fevil.com", "/%5Cevil.com", "/\tevil", " //evil.com", "evil.com"]) {
            expect(safeInternalPath(bad, "/"), bad).toBe("/");
        }
        expect(safeInternalPath(null, "/reset-password")).toBe("/reset-password");
    });
});
