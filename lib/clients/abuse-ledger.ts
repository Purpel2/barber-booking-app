import "server-only";
import { createHmac } from "crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/admin/audit-logger";

export const BLOCKED_RETENTION_DAYS = 365;
const DAY_MS = 86_400_000;
type Db = PrismaClient | Prisma.TransactionClient;

/** Numer w postaci kanonicznej (+48600100200) albo null dla pustego / zanonimizowanego. */
export function canonicalPhone(prefix: string | null | undefined, body: string | null | undefined): string | null {
    const digits = (body ?? "").replace(/\D/g, "");
    if (digits.length < 6 || /^0+$/.test(digits)) return null;
    const pre = `+${(prefix ?? "+48").replace(/\D/g, "") || "48"}`;
    return `${pre}${digits}`;
}

/** Skrót HMAC numeru telefonu (rejestr ostrzeżeń bez jawnych numerów). */
export function phoneHash(phone: string, secret: string): string {
    return createHmac("sha256", secret).update(phone).digest("hex");
}

const secret = (): string | null => {
    const s = process.env.ABUSE_LEDGER_SECRET?.trim();
    return s && s.length >= 16 ? s : null;
};

export interface AbuseSnapshot {
    noShowCount: number;
    lastNoShowAt: Date | null;
    lateCancelCount: number;
    isBlocked: boolean;
}

/** Czy jest co zapamiętać i do kiedy (null = nic). */
export function ledgerExpiry(s: AbuseSnapshot, now: Date, noShowExpirationDays: number): Date | null {
    if (s.isBlocked) return new Date(now.getTime() + BLOCKED_RETENTION_DAYS * DAY_MS);
    const candidates: number[] = [];
    if (s.noShowCount > 0) candidates.push((s.lastNoShowAt ?? now).getTime() + noShowExpirationDays * DAY_MS);
    if (s.lateCancelCount > 0) candidates.push(now.getTime() + BLOCKED_RETENTION_DAYS * DAY_MS);
    if (candidates.length === 0) return null;
    const until = Math.max(...candidates);
    return until > now.getTime() ? new Date(until) : null;
}

/** Łączenie dwóch stanów — zawsze surowszy (np. dwa usunięte konta na ten sam numer). */
export function mergeSnapshots(a: AbuseSnapshot, b: AbuseSnapshot): AbuseSnapshot {
    const last = [a.lastNoShowAt, b.lastNoShowAt].filter((d): d is Date => d instanceof Date).sort((x, y) => y.getTime() - x.getTime())[0] ?? null;
    return {
        noShowCount: Math.max(a.noShowCount, b.noShowCount),
        lastNoShowAt: last,
        lateCancelCount: Math.max(a.lateCancelCount, b.lateCancelCount),
        isBlocked: a.isBlocked || b.isBlocked,
    };
}

/**
 * Zapis przy anonimizacji (wywoływać w tej samej transakcji, PRZED nadpisaniem telefonu).
 * Konto bez ostrzeżeń, blokady i spóźnionych odwołań nie zostawia żadnego śladu.
 */
export async function rememberAbuseHistory(
    db: Db,
    user: AbuseSnapshot & { phonePrefix: string | null; phoneBody: string | null },
    now: Date = new Date()
): Promise<boolean> {
    const key = secret();
    const phone = canonicalPhone(user.phonePrefix, user.phoneBody);
    if (!key || !phone) return false;

    const settings = await db.salonSettings.findUnique({ where: { id: "default" }, select: { noShowExpirationDays: true } });
    const hash = phoneHash(phone, key);
    const existing = await db.abuseLedger.findUnique({ where: { phoneHash: hash } });
    const merged = existing && existing.expiresAt > now ? mergeSnapshots(existing, user) : { noShowCount: user.noShowCount, lastNoShowAt: user.lastNoShowAt, lateCancelCount: user.lateCancelCount, isBlocked: user.isBlocked };
    const expiresAt = ledgerExpiry(merged, now, settings?.noShowExpirationDays ?? 60);
    if (!expiresAt) return false;

    await db.abuseLedger.upsert({
        where: { phoneHash: hash },
        create: { phoneHash: hash, ...merged, expiresAt },
        update: { ...merged, expiresAt },
    });
    return true;
}

/**
 * Przy nowym koncie / zmianie numeru: liczniki z rejestru wracają na konto (surowszy stan wygrywa), wpis jest kasowany.
 * Nigdy nie rzuca — błąd rejestru nie może zablokować rejestracji.
 */
export async function restoreAbuseHistory(userId: string, phonePrefix: string | null, phoneBody: string | null, now: Date = new Date()): Promise<boolean> {
    try {
        const key = secret();
        const phone = canonicalPhone(phonePrefix, phoneBody);
        if (!key || !phone) return false;
        const hash = phoneHash(phone, key);
        const entry = await prisma.abuseLedger.findUnique({ where: { phoneHash: hash } });
        if (!entry) return false;
        if (entry.expiresAt <= now) {
            await prisma.abuseLedger.delete({ where: { phoneHash: hash } }).catch(() => undefined);
            return false;
        }
        const user = await prisma.user.findUnique({ where: { id: userId }, select: { noShowCount: true, lastNoShowAt: true, lateCancelCount: true, isBlocked: true } });
        if (!user) return false;
        const merged = mergeSnapshots(user, entry);

        await prisma.$transaction([
            prisma.user.update({ where: { id: userId }, data: merged }),
            prisma.abuseLedger.delete({ where: { phoneHash: hash } }),
        ]);
        await recordAuditLog({
            action: "ABUSE_HISTORY_RESTORED",
            entity: "User",
            entityId: userId,
            oldValues: { noShowCount: user.noShowCount, lateCancelCount: user.lateCancelCount, isBlocked: user.isBlocked },
            newValues: { noShowCount: merged.noShowCount, lateCancelCount: merged.lateCancelCount, isBlocked: merged.isBlocked },
            reason: "Numer telefonu należał do usuniętego konta z ostrzeżeniami",
        });
        return true;
    } catch (err) {
        console.error("[abuse-ledger] Nie udało się sprawdzić historii ostrzeżeń:", err);
        return false;
    }
}

/** Cron: kasowanie wygasłych wpisów (minimalizacja danych). */
export async function purgeExpiredAbuseLedger(now: Date = new Date()): Promise<number> {
    const res = await prisma.abuseLedger.deleteMany({ where: { expiresAt: { lte: now } } });
    return res.count;
}
