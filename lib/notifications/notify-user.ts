import type { NotificationType, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export interface UserNotice {
    title: string;
    message: string;
    type: NotificationType;
    linkUrl?: string;
}

/**
 * Powiadomienie w dzwonku użytkownika. Nigdy nie rzuca: wywoływać po zapisie zmiany, błąd nie cofa operacji.
 * @param userId - Odbiorca.
 * @param notice - Tytuł, treść, kategoria i link.
 * @param db - Klient bazy (także transakcja).
 */
export async function notifyUser(userId: string, notice: UserNotice, db: PrismaClient | Prisma.TransactionClient = prisma): Promise<void> {
    try {
        await db.notification.create({ data: { userId, title: notice.title, message: notice.message, type: notice.type, linkUrl: notice.linkUrl ?? null } });
    } catch (err: unknown) {
        console.error("[Powiadomienia] Błąd zapisu powiadomienia:", err);
    }
}

/** Data i godzina wizyty w strefie salonu, np. „pt., 12 grudnia, 10:30”. */
export function warsawVisitLabel(d: Date): string {
    return new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(d);
}
