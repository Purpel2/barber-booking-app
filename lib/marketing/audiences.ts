import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { matchesPreset, type AudienceMember, type AudiencePreset, type AudienceUserInput } from "@/lib/marketing/audience-presets";

export * from "@/lib/marketing/audience-presets";

/**
 * Grupy odbiorców kampanii i zgody marketingowe per kanał. Wiadomość marketingowa trafia WYŁĄCZNIE do osób ze zgodą
 * na dany kanał i bez rezygnacji (marketingOptOutAt).
 */

/** Pobiera grupę odbiorców z bazy (klienci: role USER, bez archiwum). */
export async function loadAudience(preset: AudiencePreset, options: { barberId?: string; now?: Date } = {}): Promise<AudienceMember[]> {
    const now = options.now ?? new Date();
    const users = await prisma.user.findMany({
        where: { role: "USER", isArchived: false, deletedAt: null },
        select: {
            id: true,
            fullName: true,
            email: true,
            marketingEmailConsent: true,
            marketingOptOutAt: true,
            subscriptions: { where: { status: "ACTIVE", expiresAt: { gt: now } }, select: { id: true }, take: 1 },
            reservations: {
                where: { status: { in: ["COMPLETED", "CONFIRMED", "PENDING_PAYMENT"] } },
                select: { startTime: true, status: true, barberId: true },
                orderBy: { startTime: "desc" },
                take: 20,
            },
        },
    });

    return users
        .map((u): AudienceUserInput => {
            const last = u.reservations.find((r) => r.status === "COMPLETED" && r.startTime <= now);
            return {
                id: u.id,
                fullName: u.fullName,
                email: u.email,
                marketingEmailConsent: u.marketingEmailConsent,
                marketingOptOutAt: u.marketingOptOutAt,
                hasActiveSubscription: u.subscriptions.length > 0,
                lastVisit: last ? { at: last.startTime, barberId: last.barberId } : null,
                hasUpcoming: u.reservations.some((r) => r.status !== "COMPLETED" && r.startTime > now),
            };
        })
        .filter((u) => matchesPreset(u, preset, now, options.barberId))
        .map((u) => ({
            userId: u.id,
            fullName: u.fullName,
            email: u.email,
            emailConsent: u.marketingEmailConsent,
            optedOut: Boolean(u.marketingOptOutAt),
        }));
}

/** Token linku "wypisz się" – tworzony leniwie przy pierwszej wysyłce marketingowej. */
export async function ensureUnsubscribeToken(userId: string): Promise<string> {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { unsubscribeToken: true } });
    if (user?.unsubscribeToken) return user.unsubscribeToken;
    const token = crypto.randomBytes(18).toString("base64url");
    await prisma.user.update({ where: { id: userId }, data: { unsubscribeToken: token } });
    return token;
}

/** Rezygnacja ze wszystkich kanałów marketingowych. */
export async function optOutByToken(token: string): Promise<boolean> {
    const res = await prisma.user.updateMany({
        where: { unsubscribeToken: token },
        data: { marketingEmailConsent: false, reviewEmailConsent: false, marketingOptOutAt: new Date() },
    });
    return res.count > 0;
}

/**
 * Zmiana zgód z linku rezygnacji. Włączenie kanału to ponowne udzielenie zgody (zapis daty i źródła);
 * wyłączenie obu kanałów to pełna rezygnacja (marketingOptOutAt).
 */
export async function updateConsentByToken(token: string, consent: { email: boolean; review?: boolean }): Promise<boolean> {
    const user = await prisma.user.findUnique({
        where: { unsubscribeToken: token },
        select: { id: true, marketingEmailConsent: true },
    });
    if (!user) return false;
    const review = consent.review ?? false;
    const granted = (consent.email && !user.marketingEmailConsent) || review;
    await prisma.user.update({
        where: { id: user.id },
        data: {
            marketingEmailConsent: consent.email,
            reviewEmailConsent: review,
            marketingOptOutAt: !consent.email && !review ? new Date() : null,
            ...(granted ? { marketingConsentAt: new Date(), marketingConsentSource: "UNSUBSCRIBE_PAGE" } : {}),
        },
    });
    return true;
}

