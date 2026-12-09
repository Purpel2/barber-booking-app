import "server-only";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { transactionalEmailHtml } from "@/lib/notifications/email-layout";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";
import { toWarsawDayKey } from "@/lib/db/locks";
import { getMinutesFromDate, minutesToTimeString } from "@/lib/time-utils";
import { createChangeOffer } from "@/lib/reservations/change-offer-server";

/**
 * Propozycja dla klienta po zmianie grafiku: e-mail + powiadomienie w aplikacji z linkiem do zmiany terminu
 * albo odwołania ze zwrotem. Wywoływane wyłącznie z akcji z uprawnieniem MANAGE_SCHEDULES.
 */
export async function notifyClientWithChangeOffer(params: { reservationId: string; adminId: string; reason: string | null }): Promise<{ error?: string; success?: boolean; channel?: "EMAIL" | "APP" }> {
    const r = await prisma.reservation.findUnique({
        where: { id: params.reservationId },
        include: {
            user: { select: { id: true, email: true, isGuest: true } },
            barber: { select: { name: true } },
        },
    });
    if (!r) return { error: "Nie znaleziono wizyty." };
    if (!r.user.email && r.user.isGuest) return { error: "Gość bez adresu e-mail – skontaktuj się telefonicznie lub przenieś wizytę." };

    const date = toWarsawDayKey(r.startTime).split("-").reverse().join(".");
    const time = minutesToTimeString(getMinutesFromDate(r.startTime));
    const reasonText = params.reason?.trim() || `${r.barber.name} nie przyjmie Cię ${date} o ${time}`;
    const offer = await createChangeOffer({ reservationId: r.id, reason: reasonText, createdById: params.adminId });
    if (!offer) return { error: "Nie znaleziono wizyty." };
    const url = `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}${offer.path}`;
    const message = `${reasonText}. Wybierz nowy termin albo odwołaj wizytę ze zwrotem – bez opłat i ostrzeżeń.`;

    let channel: "EMAIL" | "APP" = "APP";
    if (r.user.email) {
        try {
            const salon = await getPublicSalonProfile().catch(() => null);
            const title = `Zmiana w grafiku: wizyta ${date}, ${time}`;
            const mail = await sendEmail({
                to: r.user.email,
                subject: title,
                replyTo: salon?.email || undefined,
                text: `${message}\n\nZmień termin lub odwołaj: ${url}\n\nJeśli salon zadzwoni i ustali z Tobą nowy termin, link przestanie działać.`,
                html: transactionalEmailHtml({
                    heading: title,
                    intro: message,
                    rows: [["Obecny termin", `${date}, ${time} · ${r.barber.name}`]],
                    cta: { label: "Wybierz nowy termin lub zwrot", url },
                    salon,
                }),
            });
            if (mail.success) channel = "EMAIL";
        } catch (err) {
            console.error("Błąd wysyłki e-mail (zmiana grafiku):", err);
        }
    }

    if (!r.user.isGuest) {
        await prisma.notification.create({
            data: {
                userId: r.user.id,
                type: "SCHEDULE_CHANGE",
                title: `Zmiana w grafiku: wizyta ${date}, ${time}`,
                message,
                linkUrl: offer.path,
                isRead: false,
            },
        });
    } else if (channel !== "EMAIL") {
        return { error: "Nie udało się wysłać e-maila do gościa – skontaktuj się telefonicznie." };
    }

    await recordAuditLog({
        userId: params.adminId,
        action: "SCHEDULE_EXCEPTION_CLIENT_NOTIFIED",
        entity: "Reservation",
        entityId: r.id,
        newValues: { channel, offer: true },
    });
    return { success: true, channel };
}

