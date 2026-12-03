import { describe, it, expect, vi, afterEach } from "vitest";
import { assertEnvironment, checkEnvironment, REQUIRED_IN_PRODUCTION } from "@/lib/env/required";

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe("Walidacja zmiennych środowiskowych", () => {
    const full = Object.fromEntries(REQUIRED_IN_PRODUCTION.map((k) => [k, k === "NEXT_PUBLIC_APP_URL" ? "https://freshcut.pl" : "x"]));

    it("produkcja bez kluczy krytycznych → wyjątek z listą brakujących", () => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        expect(() => assertEnvironment({ NODE_ENV: "production", ...full, STRIPE_WEBHOOK_SECRET: "", CRON_SECRET: undefined })).toThrow(
            /STRIPE_WEBHOOK_SECRET, CRON_SECRET/
        );
    });

    it("brak RESEND / sekretu webhooka tylko ostrzega", () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const report = assertEnvironment({ NODE_ENV: "production", ...full });
        expect(report.missingRequired).toEqual([]);
        expect(report.warnings).toHaveLength(2);
        expect(warn).toHaveBeenCalledTimes(2);
    });

    it("poza produkcją nic nie jest wymagane; http:// w produkcji ostrzega", () => {
        expect(checkEnvironment({ NODE_ENV: "development" }).missingRequired).toEqual([]);
        const r = checkEnvironment({ NODE_ENV: "production", ...full, NEXT_PUBLIC_APP_URL: "http://x.pl", RESEND_API_KEY: "a", RESEND_WEBHOOK_SECRET: "c" });
        expect(r.warnings).toEqual([expect.stringContaining("https://")]);
    });
});
