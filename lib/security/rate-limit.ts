import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";

/**
 * Klucz limitu zdarzeń w oknie czasu, trwałego w bazie (pamięć procesu nie działa na serverless).
 * Klucz jest haszowany, więc w bazie nie ma surowych adresów IP.
 */
export function rateLimitKey(scope: string, value: string): string {
    const salt = process.env.RATE_LIMIT_SALT || process.env.CRON_SECRET || "freshcut";
    return createHash("sha256").update(`${scope}:${salt}:${value.trim().toLowerCase()}`).digest("hex");
}

export interface RateLimitResult {
    allowed: boolean;
    remaining: number;
    retryAfterSeconds: number;
}

/**
 * Sprawdza i — gdy dozwolone — rejestruje zdarzenie. Stare wpisy klucza są usuwane przy okazji.
 * Atomowo: transakcja z blokadą doradczą na klucz, więc równoległe żądania nie przeskoczą limitu.
 */
export async function consumeRateLimit(key: string, limit: number, windowMs: number, now = new Date()): Promise<RateLimitResult> {
    const since = new Date(now.getTime() - windowMs);
    return prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`rate:${key}`}))`;
        await tx.rateLimitEvent.deleteMany({ where: { key, createdAt: { lt: since } } });
        const recent = await tx.rateLimitEvent.findMany({
            where: { key, createdAt: { gte: since } },
            orderBy: { createdAt: "asc" },
            select: { createdAt: true },
        });
        if (recent.length >= limit) {
            const oldest = recent[0].createdAt.getTime();
            return { allowed: false, remaining: 0, retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - now.getTime()) / 1000)) };
        }
        await tx.rateLimitEvent.create({ data: { key, createdAt: now } });
        return { allowed: true, remaining: limit - recent.length - 1, retryAfterSeconds: 0 };
    });
}

/** IP klienta z nagłówków proxy. */
export async function clientIp(): Promise<string> {
    try {
        const { headers } = await import("next/headers");
        const h = await headers();
        return (
            h.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
            h.get("x-real-ip")?.trim() ||
            h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
            "unknown"
        );
    } catch {
        return "unknown";
    }
}

/** Czas oczekiwania po polsku („za 3 min”, „za 40 s”). */
export function retryLabel(seconds: number): string {
    return seconds >= 90 ? `za ${Math.ceil(seconds / 60)} min` : `za ${Math.max(1, seconds)} s`;
}

/**
 * Kilka limitów naraz (np. na IP i na e-mail). Zwraca komunikat błędu albo null, gdy można działać.
 * Kolejność ma znaczenie: pierwszy przekroczony limit kończy sprawdzanie (kolejne nie zużywają puli).
 */
export async function checkRateLimits(rules: Array<{ scope: string; value: string; limit: number; windowMs: number }>, message = "Za dużo prób"): Promise<string | null> {
    for (const r of rules) {
        if (!r.value) continue;
        const res = await consumeRateLimit(rateLimitKey(r.scope, r.value), r.limit, r.windowMs);
        if (!res.allowed) return `${message}. Spróbuj ponownie ${retryLabel(res.retryAfterSeconds)}.`;
    }
    return null;
}
