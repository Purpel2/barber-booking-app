import type { NotificationType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { deliveryStatusOf, type DispatchResult } from "@/lib/notifications/dispatch-status";
import { formatWarsawDateTime, transactionalEmailHtml } from "@/lib/notifications/email-layout";
import { getPublicSalonProfile, type PublicSalonProfile } from "@/lib/settings/public-settings";
import { staffCategoryForReservationEvent, wantsStaffNotification } from "@/lib/staff/settings";

export type ReservationEventType =
    | "BOOKED"
    | "PAID"
    | "CANCELLED_BY_CLIENT"
    | "CANCELLED_BY_SALON"
    | "RESCHEDULED_BY_CLIENT"
    | "RESCHEDULED_BY_SALON";

export interface ReservationEventPayload {
    reservationId: string;
    actorUserId?: string | null;
    reason?: string | null;
    previousStartTime?: Date | null;
    refund?: { status: "REFUNDED" | "FAILED" | "NONE"; amount?: number } | null;
}

export interface EventDispatchReport {
    inApp: number;
    email: "SENT" | "FAILED" | "SKIPPED" | "NONE";
}

interface Copy {
    clientTitle: string;
    clientMessage: string;
    emailHeading: string;
    emailIntro: string;
    barberTitle: string;
    barberMessage: string;
    type: NotificationType;
    notifyBarber: boolean;
}

function copyFor(type: ReservationEventType, ctx: { when: string; previous: string | null; barber: string; client: string; reason: string | null }): Copy {
    const why = ctx.reason ? ` Powód: ${ctx.reason}.` : "";
    switch (type) {
        case "BOOKED":
            return {
                clientTitle: "Wizyta zarezerwowana",
                clientMessage: `${ctx.when} u ${ctx.barber}. Do zobaczenia!`,
                emailHeading: "Potwierdzenie rezerwacji",
                emailIntro: `Cześć ${ctx.client}, Twoja wizyta jest potwierdzona.`,
                barberTitle: "Nowa rezerwacja",
                barberMessage: `${ctx.client} — ${ctx.when}.`,
                type: "APPOINTMENT",
                notifyBarber: true,
            };
        case "PAID":
            return {
                clientTitle: "Płatność przyjęta — wizyta potwierdzona",
                clientMessage: `${ctx.when} u ${ctx.barber}. Potwierdzenie płatności wysłaliśmy e-mailem.`,
                emailHeading: "Płatność przyjęta",
                emailIntro: `Cześć ${ctx.client}, otrzymaliśmy płatność online — Twoja wizyta jest potwierdzona.`,
                barberTitle: "Nowa opłacona rezerwacja",
                barberMessage: `${ctx.client} — ${ctx.when} (opłacona online).`,
                type: "APPOINTMENT",
                notifyBarber: true,
            };
        case "CANCELLED_BY_CLIENT":
            return {
                clientTitle: "Wizyta odwołana",
                clientMessage: `Odwołano wizytę ${ctx.when} u ${ctx.barber}.`,
                emailHeading: "Wizyta odwołana",
                emailIntro: `Cześć ${ctx.client}, potwierdzamy odwołanie wizyty. Zapraszamy ponownie!`,
                barberTitle: "Klient odwołał wizytę",
                barberMessage: `${ctx.client} odwołał(a) wizytę ${ctx.when}.${why}`,
                type: "CANCELLATION",
                notifyBarber: true,
            };
        case "CANCELLED_BY_SALON":
            return {
                clientTitle: "Salon odwołał Twoją wizytę",
                clientMessage: `Wizyta ${ctx.when} u ${ctx.barber} została odwołana.${why} Wybierz nowy termin.`,
                emailHeading: "Wizyta odwołana przez salon",
                emailIntro: `Cześć ${ctx.client}, przepraszamy — musieliśmy odwołać Twoją wizytę.${why}`,
                barberTitle: "Wizyta odwołana",
                barberMessage: `Odwołano wizytę ${ctx.client} ${ctx.when}.`,
                type: "CANCELLATION",
                notifyBarber: true,
            };
        case "RESCHEDULED_BY_CLIENT":
            return {
                clientTitle: "Zmieniono termin wizyty",
                clientMessage: `Nowy termin: ${ctx.when} u ${ctx.barber}.`,
                emailHeading: "Nowy termin wizyty",
                emailIntro: `Cześć ${ctx.client}, zapisaliśmy nowy termin Twojej wizyty.`,
                barberTitle: "Klient zmienił termin",
                barberMessage: `${ctx.client}: ${ctx.previous ?? "poprzedni termin"} → ${ctx.when}.`,
                type: "APPOINTMENT",
                notifyBarber: true,
            };
        case "RESCHEDULED_BY_SALON":
            return {
                clientTitle: "Salon zmienił termin Twojej wizyty",
                clientMessage: `Nowy termin: ${ctx.when} u ${ctx.barber}.${why}`,
                emailHeading: "Zmiana terminu wizyty",
                emailIntro: `Cześć ${ctx.client}, Twoja wizyta została przeniesiona.${why} Jeśli nowy termin Ci nie odpowiada, odwołaj ją albo zadzwoń do salonu.`,
                barberTitle: "Wizyta przeniesiona",
                barberMessage: `${ctx.client}: ${ctx.previous ?? "poprzedni termin"} → ${ctx.when}.`,
                type: "APPOINTMENT",
                notifyBarber: true,
            };
    }
}

const appOrigin = () => process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

/**
 * Powiadamia o zdarzeniu rezerwacji (zapis, zmiana, odwołanie, płatność): klienta w aplikacji i e-mailem oraz barbera.
 * Nie rzuca błędów; zwraca raport wysyłki.
 */
export async function notifyEvent(type: ReservationEventType, payload: ReservationEventPayload): Promise<EventDispatchReport> {
    const report: EventDispatchReport = { inApp: 0, email: "NONE" };
    try {
        const r = await prisma.reservation.findUnique({
            where: { id: payload.reservationId },
            select: {
                id: true,
                startTime: true,
                totalPrice: true,
                user: { select: { id: true, fullName: true, email: true, phonePrefix: true, phoneBody: true, isGuest: true, isArchived: true } },
                barber: { select: { name: true, userId: true, user: { select: { email: true, staffSettings: true } } } },
                services: { select: { service: { select: { name: true } } } },
            },
        });
        if (!r) return report;

        const when = formatWarsawDateTime(r.startTime);
        const previous = payload.previousStartTime ? formatWarsawDateTime(payload.previousStartTime) : null;
        const copy = copyFor(type, { when, previous, barber: r.barber.name, client: r.user.fullName, reason: payload.reason?.trim() || null });
        const refundLine =
            payload.refund?.status === "REFUNDED"
                ? ` Zwrot ${payload.refund.amount?.toFixed(2).replace(".", ",")} zł został zlecony — środki wrócą w ciągu 5–10 dni roboczych.`
                : payload.refund?.status === "FAILED"
                  ? " Zwrot płatności online realizujemy ręcznie — skontaktujemy się w razie pytań."
                  : "";
        if (refundLine) {
            copy.clientMessage += refundLine;
            copy.emailIntro += refundLine;
        }
        const clientActive = !r.user.isArchived && !r.user.isGuest;

        const inApp: { userId: string; title: string; message: string; type: NotificationType; linkUrl: string }[] = [];
        if (clientActive) inApp.push({ userId: r.user.id, title: copy.clientTitle, message: copy.clientMessage, type: copy.type, linkUrl: "/profile/appointments" });
        const barberCategory = staffCategoryForReservationEvent(type);
        const barberSettings = r.barber.user?.staffSettings;
        const barberEligible = copy.notifyBarber && r.barber.userId && r.barber.userId !== payload.actorUserId && r.barber.userId !== r.user.id;
        if (barberEligible && wantsStaffNotification(barberSettings, barberCategory, "inApp")) {
            inApp.push({ userId: r.barber.userId!, title: copy.barberTitle, message: copy.barberMessage, type: copy.type, linkUrl: "/staff/my-chair" });
        }
        if (inApp.length > 0) {
            await prisma.notification.createMany({ data: inApp });
            report.inApp = inApp.length;
        }

        const log = async (channel: string, recipient: string, res: DispatchResult) => {
            await prisma.notificationDeliveryLog.create({
                data: {
                    referenceId: r.id,
                    userId: r.user.id,
                    channel,
                    recipient,
                    status: deliveryStatusOf(res),
                    error: res.error ?? null,
                    providerMessageId: res.messageId,
                    metadata: { provider: res.provider, event: type },
                },
            });
        };

        if (clientActive && r.user.email) {
            const salon: PublicSalonProfile | null = await getPublicSalonProfile().catch(() => null);
            const res = await sendEmail({
                to: r.user.email,
                subject: `Fresh Cut: ${copy.emailHeading}`,
                text: `${copy.emailIntro}\n\nTermin: ${when}\nBarber: ${r.barber.name}`,
                html: transactionalEmailHtml({
                    heading: copy.emailHeading,
                    intro: copy.emailIntro,
                    rows: [
                        ["Termin", when],
                        ...(previous ? ([["Poprzedni termin", previous]] as [string, string][]) : []),
                        ["Barber", r.barber.name],
                        ["Usługi", r.services.map((s) => s.service.name).join(", ") || "—"],
                        ["Kwota", `${Number(r.totalPrice).toFixed(2)} zł`],
                        ...(payload.refund?.status === "REFUNDED" ? ([["Zwrot", `${payload.refund.amount?.toFixed(2)} zł (Stripe)`]] as [string, string][]) : []),
                    ],
                    cta: type.startsWith("CANCELLED") ? { label: "Zarezerwuj nowy termin", url: `${appOrigin()}/reservations` } : { label: "Moje wizyty", url: `${appOrigin()}/profile/appointments` },
                    salon,
                }),
            });
            report.email = deliveryStatusOf(res);
            await log(`EMAIL_EVENT_${type}`, r.user.email, res);
        }

        const barberEmail = r.barber.user?.email;
        if (barberEligible && barberEmail && wantsStaffNotification(barberSettings, barberCategory, "email")) {
            const salon: PublicSalonProfile | null = await getPublicSalonProfile().catch(() => null);
            const res = await sendEmail({
                to: barberEmail,
                subject: `Fresh Cut: ${copy.barberTitle}`,
                text: `${copy.barberMessage}\n\nTermin: ${when}`,
                html: transactionalEmailHtml({
                    heading: copy.barberTitle,
                    intro: copy.barberMessage,
                    rows: [["Termin", when], ...(previous ? ([["Poprzedni termin", previous]] as [string, string][]) : [])],
                    cta: { label: "Mój fotel", url: `${appOrigin()}/staff/my-chair` },
                    salon,
                }),
            });
            await log(`EMAIL_STAFF_${type}`, barberEmail, res);
        }
    } catch (err) {
        console.error(`[notifyEvent] ${type} dla ${payload.reservationId} — powiadomienia nie zostały wysłane:`, err);
    }
    return report;
}
