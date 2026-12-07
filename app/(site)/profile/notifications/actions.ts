"use server";

import { prisma } from "@/lib/prisma";
import { createClient } from "@/utils/supabase/server";
import { revalidatePath } from "next/cache";

/**
 * Server Action pobierający powiadomienia użytkownika z bazy danych.
 * @returns Obiekt zawierający listę powiadomień użytkownika oraz liczbę nieprzeczytanych powiadomień.
 * @throws Błąd, jeśli użytkownik nie jest zalogowany lub wystąpi problem z pobraniem danych z bazy.
 */
export async function getUserNotifications() {
    try {
        const supabase = await createClient();
        const { data: { user: authUser } } = await supabase.auth.getUser();

        if (!authUser) {
            return { notifications: [], unreadCount: 0 };
        }

        const notifications = await prisma.notification.findMany({
            where: { userId: authUser.id },
            orderBy: { createdAt: "desc" },
        });

        const unreadCount = notifications.filter((n) => !n.isRead).length;

        return { notifications, unreadCount };
    } catch (err: unknown) {
        console.error("Błąd getUserNotifications:", err);
        return { notifications: [], unreadCount: 0 };
    }
}

/**
 * Nieprzeczytane powiadomienia zalogowanego klienta utworzone po wskazanej chwili (lekkie odpytywanie dzwonka).
 * @param sinceIso - Chwila ostatniego sprawdzenia (ISO).
 * @returns Liczba nieprzeczytanych i nowe pozycje (tytuł i typ), najnowsze pierwsze.
 */
export async function getNewNotificationsSinceAction(sinceIso: string): Promise<{ unreadCount: number; items: { id: string; title: string }[]; checkedAt: string }> {
    const checkedAt = new Date().toISOString();
    const since = new Date(sinceIso);
    if (Number.isNaN(since.getTime())) return { unreadCount: 0, items: [], checkedAt };
    try {
        const supabase = await createClient();
        const { data: { user: authUser } } = await supabase.auth.getUser();
        if (!authUser) return { unreadCount: 0, items: [], checkedAt };
        const [unreadCount, items] = await Promise.all([
            prisma.notification.count({ where: { userId: authUser.id, isRead: false } }),
            prisma.notification.findMany({
                where: { userId: authUser.id, isRead: false, createdAt: { gt: since } },
                orderBy: { createdAt: "desc" },
                take: 3,
                select: { id: true, title: true },
            }),
        ]);
        return { unreadCount, items, checkedAt };
    } catch (err: unknown) {
        console.error("Błąd getNewNotificationsSinceAction:", err);
        return { unreadCount: 0, items: [], checkedAt };
    }
}

/**
 * Server Action oznaczający pojedyncze powiadomienie jako przeczytane w bazie danych.
 * @param id - Identyfikator powiadomienia, które ma zostać oznaczone jako przeczytane.
 * @returns Obiekt zawierający informację o powodzeniu operacji.
 * @throws Błąd, jeśli użytkownik nie jest zalogowany lub powiadomienie nie istnieje.
 */
export async function markNotificationAsRead(id: string) {
    try {
        const supabase = await createClient();
        const { data: { user: authUser } } = await supabase.auth.getUser();

        if (!authUser) return { success: false };

        await prisma.notification.updateMany({
            where: { id, userId: authUser.id },
            data: { isRead: true },
        });

        revalidatePath("/profile/notifications");
        revalidatePath("/profile");
        return { success: true };
    } catch {
        return { success: false };
    }
}

/**
 * Server Action oznaczający wszystkie powiadomienia użytkownika jako przeczytane w bazie danych.
 * @returns Obiekt zawierający informację o powodzeniu operacji.
 * @throws Błąd, jeśli użytkownik nie jest zalogowany lub wystąpi problem z aktualizacją danych w bazie.
 */
export async function markAllNotificationsAsRead() {
    try {
        const supabase = await createClient();
        const { data: { user: authUser } } = await supabase.auth.getUser();

        if (!authUser) return { success: false };

        await prisma.notification.updateMany({
            where: { userId: authUser.id, isRead: false },
            data: { isRead: true },
        });

        revalidatePath("/profile/notifications");
        revalidatePath("/profile");
        return { success: true };
    } catch {
        return { success: false };
    }
}

/**
 * Server Action usuwający pojedyncze powiadomienie użytkownika z bazy danych.
 * @param id - Identyfikator powiadomienia, które ma zostać usunięte.
 * @returns Obiekt zawierający informację o powodzeniu operacji.
 * @throws Błąd, jeśli użytkownik nie jest zalogowany lub powiadomienie nie istnieje.
 */
export async function deleteNotification(id: string) {
    try {
        const supabase = await createClient();
        const { data: { user: authUser } } = await supabase.auth.getUser();

        if (!authUser) return { success: false };

        await prisma.notification.deleteMany({
            where: { id, userId: authUser.id },
        });

        revalidatePath("/profile/notifications");
        revalidatePath("/profile");
        return { success: true };
    } catch {
        return { success: false };
    }
}

/**
 * Server Action usuwający wszystkie powiadomienia użytkownika z bazy danych.
 * @returns Obiekt zawierający informację o powodzeniu operacji.
 * @throws Błąd, jeśli użytkownik nie jest zalogowany lub wystąpi problem z usunięciem danych w bazie.
 */
export async function clearAllNotifications() {
    try {
        const supabase = await createClient();
        const { data: { user: authUser } } = await supabase.auth.getUser();

        if (!authUser) return { success: false };

        await prisma.notification.deleteMany({
            where: { userId: authUser.id },
        });

        revalidatePath("/profile/notifications");
        revalidatePath("/profile");
        return { success: true };
    } catch {
        return { success: false };
    }
}

export interface MyMarketingConsent {
    email: boolean;
    review: boolean;
    hasPhone: boolean;
    hasEmail: boolean;
    consentAt: string | null;
    optedOut: boolean;
}

/** Zgody marketingowe zalogowanego klienta zapisane w bazie. */
export async function getMyMarketingConsentAction(): Promise<MyMarketingConsent | null> {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const u = await prisma.user.findUnique({
        where: { id: user.id },
        select: { marketingEmailConsent: true, reviewEmailConsent: true, marketingConsentAt: true, marketingOptOutAt: true, phoneBody: true, email: true },
    });
    if (!u) return null;
    return {
        email: u.marketingEmailConsent,
        review: u.reviewEmailConsent,
        hasPhone: Boolean(u.phoneBody),
        hasEmail: Boolean(u.email),
        consentAt: u.marketingConsentAt?.toISOString() ?? null,
        optedOut: Boolean(u.marketingOptOutAt),
    };
}

/** Zmiana zgód przez klienta (źródło PROFILE). Wyrażenie zgody znosi wcześniejszą rezygnację. */
export async function updateMyMarketingConsentAction(consent: { email: boolean; review?: boolean }): Promise<{ success: boolean; message?: string }> {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, message: "Musisz być zalogowany." };
    const granting = consent.email || Boolean(consent.review);
    const now = new Date();
    await prisma.user.update({
        where: { id: user.id },
        data: {
            marketingEmailConsent: consent.email,
            ...(consent.review !== undefined ? { reviewEmailConsent: consent.review } : {}),
            ...(granting ? { marketingConsentAt: now, marketingConsentSource: "PROFILE", marketingOptOutAt: null } : {}),
        },
    });
    revalidatePath("/profile/settings");
    return { success: true };
}
