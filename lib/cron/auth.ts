import { timingSafeEqual } from "node:crypto";

/**
 * Autoryzacja endpointów cron: wyłącznie nagłówek `Authorization: Bearer <CRON_SECRET>` (tak wywołuje Vercel Cron).
 * Bez CRON_SECRET endpoint jest zamknięty w każdym środowisku, także w dev. Porównanie w stałym czasie.
 */
export function isAuthorizedCronRequest(headers: Headers, env: Record<string, string | undefined> = process.env): boolean {
    const secret = env.CRON_SECRET?.trim();
    if (!secret) {
        console.error("[cron] CRON_SECRET nie jest ustawiony — żądanie odrzucone.");
        return false;
    }
    const header = headers.get("authorization") ?? "";
    if (!header.startsWith("Bearer ")) return false;
    const given = Buffer.from(header.slice(7).trim());
    const expected = Buffer.from(secret);
    return given.length === expected.length && timingSafeEqual(given, expected);
}
