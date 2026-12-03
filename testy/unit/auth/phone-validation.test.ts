import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { validatePhone } from "@/lib/validation/phone";

afterEach(() => vi.restoreAllMocks());

describe("Walidacja numeru telefonu", () => {
    it("+48: dokładnie 9 cyfr; normalizacja spacji i prefiksu", () => {
        expect(validatePhone("+48", "600 100 200")).toEqual({ ok: true, phonePrefix: "+48", phoneBody: "600100200" });
        expect(validatePhone("+48", "+48600100200")).toEqual({ ok: true, phonePrefix: "+48", phoneBody: "600100200" });
        expect(validatePhone("+48", "0048600100200")).toEqual({ ok: true, phonePrefix: "+48", phoneBody: "600100200" });
        expect(validatePhone("+48", "60010020").ok).toBe(false);
        expect(validatePhone("+48", "6001002001").ok).toBe(false);
        expect(validatePhone("+48", "000000000").ok).toBe(false);
        expect(validatePhone("+48", "60a100200").ok).toBe(false);
        expect(validatePhone("+99", "600100200").ok).toBe(false);
        expect(validatePhone("+44", "7911123456").ok).toBe(true);
    });
});
