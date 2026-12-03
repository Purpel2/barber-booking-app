import { describe, it, expect, vi, afterEach } from "vitest";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { NOT_CONFIGURED } from "@/lib/notifications/dispatch-status";

const jsonResponse = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe("Wysyłka e-maili (sendEmail)", () => {
    it("produkcja bez klucza → NOT_CONFIGURED (nie udaje sukcesu)", async () => {
        vi.stubEnv("NODE_ENV", "production");
        vi.stubEnv("RESEND_API_KEY", "");
        vi.spyOn(console, "error").mockImplementation(() => {});
        expect(await sendEmail({ to: "a@b.pl", subject: "s", html: "h" })).toMatchObject({ success: false, provider: "NONE", error: NOT_CONFIGURED });
    });

    it("błąd Resend (422) i brak id → FAILED", async () => {
        vi.stubEnv("RESEND_API_KEY", "re_x");
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(422, { name: "validation_error", message: "Invalid `to`" })));
        expect(await sendEmail({ to: "zly", subject: "s", html: "h" })).toMatchObject({ success: false, provider: "RESEND" });
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(200, {})));
        expect((await sendEmail({ to: "a@b.pl", subject: "s", html: "h" })).success).toBe(false);
    });

    it("sukces → RESEND z id", async () => {
        vi.stubEnv("RESEND_API_KEY", "re_x");
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(200, { id: "em_1" })));
        expect(await sendEmail({ to: "a@b.pl", subject: "s", html: "h" })).toEqual({ success: true, provider: "RESEND", messageId: "em_1" });
    });
});
