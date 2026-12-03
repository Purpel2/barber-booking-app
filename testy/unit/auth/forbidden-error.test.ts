import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { ForbiddenError, isForbiddenError } from "@/lib/auth/forbidden-error";

afterEach(() => vi.restoreAllMocks());

describe("Odmowa dostępu (ForbiddenError)", () => {
    it("rozpoznaje instancję i postać po serializacji serwer → klient", () => {
        const e = new ForbiddenError("VIEW_FINANCES");
        expect(isForbiddenError(e)).toBe(true);
        expect(e.message).toBe("Brak wymaganych uprawnień: VIEW_FINANCES");
        expect(isForbiddenError({ name: "Error", message: "x", digest: "FORBIDDEN:VIEW_FINANCES" })).toBe(true);
        expect(isForbiddenError({ name: "ForbiddenError", message: "" })).toBe(true);
        expect(isForbiddenError(new Error("Coś innego"))).toBe(false);
        expect(isForbiddenError(null)).toBe(false);
    });
});
