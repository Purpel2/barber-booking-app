import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { retryLabel } from "@/lib/security/rate-limit";

describe("Komunikat limitu prób", () => {
    it("sekundy i minuty", () => {
        expect(retryLabel(40)).toBe("za 40 s");
        expect(retryLabel(600)).toBe("za 10 min");
    });
});
