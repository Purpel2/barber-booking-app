import type { NotificationType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { transactionalEmailHtml } from "@/lib/notifications/email-layout";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";
import { wantsStaffNotification, type StaffNotificationCategory } from "@/lib/staff/settings";

export interface StaffNotice {
    userId: string;
    category: StaffNotificationCategory;
    title: string;
    message: string;
    linkUrl: string;
    type?: NotificationType;
}

const appOrigin = () => process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

/**
 * Powiadomienie pracownika zgodnie z jego ustawieniami: w aplikacji i/lub e-mailem.
 * Nigdy nie rzuca: wywoływać po zapisie zmiany, awaria kanału nie cofa operacji.
 */
export async function notifyStaffUser(notice: StaffNotice): Promise<{ inApp: boolean; email: boolean }> {
    const out = { inApp: false, email: false };
    try {
        const user = await prisma.user.findUnique({ where: { id: notice.userId }, select: { email: true, staffSettings: true, isArchived: true } });
        if (!user || user.isArchived) return out;

        if (wantsStaffNotification(user.staffSettings, notice.category, "inApp")) {
            await prisma.notification.create({
                data: { userId: notice.userId, title: notice.title, message: notice.message, type: notice.type ?? "ANNOUNCEMENT", linkUrl: notice.linkUrl },
            });
            out.inApp = true;
        }
        if (user.email && wantsStaffNotification(user.staffSettings, notice.category, "email")) {
            const salon = await getPublicSalonProfile().catch(() => null);
            const res = await sendEmail({
                to: user.email,
                subject: `Fresh Cut: ${notice.title}`,
                text: `${notice.message}\n\n${appOrigin()}${notice.linkUrl}`,
                html: transactionalEmailHtml({
                    heading: notice.title,
                    intro: notice.message,
                    rows: [],
                    cta: { label: "Otwórz stanowisko", url: `${appOrigin()}${notice.linkUrl}` },
                    salon,
                }),
            });
            out.email = res.success;
        }
    } catch (err) {
        console.error(`[notifyStaffUser] ${notice.category} dla ${notice.userId}:`, err);
    }
    return out;
}

/**
 * Informacja dla barbera o zmianie w jego grafiku (kategoria „Grafik i urlopy”). Pomija zmiany wprowadzone przez niego samego.
 * @param barberId - Barber, którego grafik się zmienił.
 * @param actorUserId - Kto wprowadził zmianę.
 * @param title - Tytuł powiadomienia.
 * @param message - Treść powiadomienia.
 */
export async function notifyBarberScheduleChange(barberId: string, actorUserId: string, title: string, message: string): Promise<void> {
    try {
        const barber = await prisma.barber.findUnique({ where: { id: barberId }, select: { userId: true } });
        if (!barber?.userId || barber.userId === actorUserId) return;
        await notifyStaffUser({ userId: barber.userId, category: "SCHEDULE", title, message, linkUrl: "/staff/schedule" });
    } catch (err: unknown) {
        console.error("[Grafik] Powiadomienie barbera nieudane:", err);
    }
}
