import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Weryfikacja podpisu webhooka Resend (format Svix): HMAC-SHA256 z `${svix-id}.${svix-timestamp}.${body}`,
 * klucz = base64 po prefiksie `whsec_`. Tolerancja zegara 5 min (ochrona przed powtórzeniem).
 */
export function verifyResendSignature(params: {
    secret: string;
    id: string | null;
    timestamp: string | null;
    signature: string | null;
    body: string;
    now?: number;
}): boolean {
    const { secret, id, timestamp, signature, body } = params;
    if (!id || !timestamp || !signature) return false;
    const ts = Number(timestamp);
    const now = Math.floor((params.now ?? Date.now()) / 1000);
    if (!Number.isFinite(ts) || Math.abs(now - ts) > 300) return false;

    const key = Buffer.from(secret.startsWith("whsec_") ? secret.slice(6) : secret, "base64");
    const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest();
    return signature.split(" ").some((part) => {
        const [version, sig] = part.split(",");
        if (version !== "v1" || !sig) return false;
        const given = Buffer.from(sig, "base64");
        return given.length === expected.length && timingSafeEqual(given, expected);
    });
}

/** Zdarzenie Resend → status wpisu w dzienniku doręczeń (null = ignorujemy). */
export function deliveryStatusForResendEvent(type: string): "DELIVERED" | "BOUNCED" | "COMPLAINED" | "FAILED" | null {
    switch (type) {
        case "email.delivered":
            return "DELIVERED";
        case "email.bounced":
            return "BOUNCED";
        case "email.complained":
            return "COMPLAINED";
        case "email.failed":
            return "FAILED";
        default:
            return null;
    }
}
