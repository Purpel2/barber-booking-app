import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { createHmac } from "node:crypto";
import { verifyResendSignature, deliveryStatusForResendEvent } from "@/lib/notifications/resend-webhook";
import { marketingEmailHeaders } from "@/lib/marketing/campaign-queue";

afterEach(() => vi.restoreAllMocks());

describe("Podpis webhooka Resend (Svix)", () => {
    const key = Buffer.from("super-tajny-klucz-webhooka-resend");
    const secret = `whsec_${key.toString("base64")}`;
    const sign = (id: string, ts: string, body: string) => createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64");

    it("akceptuje poprawny podpis i odrzuca zmieniony / przeterminowany", () => {
        const now = 1_800_000_000_000;
        const ts = String(Math.floor(now / 1000));
        const body = '{"type":"email.delivered"}';
        const sig = `v1,${sign("msg_1", ts, body)}`;
        expect(verifyResendSignature({ secret, id: "msg_1", timestamp: ts, signature: sig, body, now })).toBe(true);
        expect(verifyResendSignature({ secret, id: "msg_1", timestamp: ts, signature: `v1,zly v1,${sign("msg_1", ts, body)}`, body, now })).toBe(true);
        expect(verifyResendSignature({ secret, id: "msg_1", timestamp: ts, signature: sig, body: body + " ", now })).toBe(false);
        expect(verifyResendSignature({ secret, id: "msg_1", timestamp: ts, signature: sig, body, now: now + 10 * 60_000 })).toBe(false);
        expect(verifyResendSignature({ secret, id: null, timestamp: ts, signature: sig, body, now })).toBe(false);
    });

    it("mapowanie zdarzeń", () => {
        expect(deliveryStatusForResendEvent("email.delivered")).toBe("DELIVERED");
        expect(deliveryStatusForResendEvent("email.bounced")).toBe("BOUNCED");
        expect(deliveryStatusForResendEvent("email.complained")).toBe("COMPLAINED");
        expect(deliveryStatusForResendEvent("email.opened")).toBeNull();
    });

    it("nagłówki List-Unsubscribe (RFC 8058) wskazują adres one-click", () => {
        vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://freshcut.pl");
        expect(marketingEmailHeaders("tok_abcdefghijklmnop")).toEqual({
            "List-Unsubscribe": "<https://freshcut.pl/api/unsubscribe/tok_abcdefghijklmnop>",
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        });
        vi.unstubAllEnvs();
    });
});
