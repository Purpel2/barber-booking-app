import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { isAuthorizedCronRequest } from "@/lib/cron/auth";

afterEach(() => vi.restoreAllMocks());

describe("Autoryzacja endpointów cron", () => {
    const h = (o: Record<string, string>) => new Headers(o);
    it("wyłącznie Bearer z poprawnym sekretem", () => {
        const env = { CRON_SECRET: "s3cret-value" };
        expect(isAuthorizedCronRequest(h({ authorization: "Bearer s3cret-value" }), env)).toBe(true);
        expect(isAuthorizedCronRequest(h({ authorization: "Bearer zly" }), env)).toBe(false);
        expect(isAuthorizedCronRequest(h({ "x-cron-secret": "s3cret-value" }), env)).toBe(false);
        expect(isAuthorizedCronRequest(h({ authorization: "s3cret-value" }), env)).toBe(false);
    });
    it("bez CRON_SECRET zamknięty w każdym środowisku", () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        expect(isAuthorizedCronRequest(h({ authorization: "Bearer " }), { NODE_ENV: "development" })).toBe(false);
    });
});
