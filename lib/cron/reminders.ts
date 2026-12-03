import { prisma } from "@/lib/prisma";
import { loadReminderRules } from "@/lib/notifications/reminder-rules";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";
import { sendEmail } from "@/lib/notifications/email-dispatcher";

export interface ProcessRemindersOptions {
    targetTime?: Date;
    forceAll?: boolean;
}

export interface ReminderItemDetail {
    reservationId: string;
    customerName: string;
    startTime: string;
    type: "24H" | "2H";
    channelsSent: string[];
    channelsSkipped: string[];
}

export interface ProcessRemindersResult {
    processedCount: number;
    reminders24hCount: number;
    reminders2hCount: number;
    skippedCount: number;
    details: ReminderItemDetail[];
}

/**
 * Formatuje datę wizyty w języku polskim (np. "27 października 2026 o 14:00").
 */
export function formatAppointmentDateTime(date: Date): { dateStr: string; timeStr: string; fullStr: string } {
    const d = new Date(date);
    const dateStr = d.toLocaleDateString("pl-PL", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
    });
    const timeStr = d.toLocaleTimeString("pl-PL", {
        hour: "2-digit",
        minute: "2-digit",
    });
    return {
        dateStr,
        timeStr,
        fullStr: `${dateStr} o godz. ${timeStr}`,
    };
}

/**
 * Generuje treść szablonu HTML wiadomości e-mail z przypomnieniem o wizycie.
 */
export function generateReminderEmailHtml(params: {
    customerName: string;
    barberName: string;
    serviceNames: string;
    totalPrice: number;
    dateTimeStr: string;
    reminderType: "24H" | "2H";
    salon?: { name: string; address: string; phone: string } | null;
    appUrl?: string;
}): string {
    const is24h = params.reminderType === "24H";
    const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
    const salonName = esc(params.salon?.name ?? "Fresh Cut Barbershop");
    const address = params.salon?.address ? esc(params.salon.address) : "";
    const appUrl = esc(params.appUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000");
    const title = is24h
        ? "Twoja wizyta w Fresh Cut Barbershop już jutro!"
        : "Twoja wizyta w Fresh Cut Barbershop za 2 godziny!";

    return `
<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="utf-8">
  <title>${title}</title>
</head>
<body style="margin: 0; padding: 24px; background-color: #0d0c0c; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #e4e2e2;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 580px; margin: 0 auto; background-color: #161515; border-radius: 16px; border: 1px solid #2d2a2a; overflow: hidden;">
    <tr>
      <td style="padding: 32px 28px 24px; text-align: center; border-bottom: 1px solid #2d2a2a; background: linear-gradient(180deg, #1f1d1d 0%, #161515 100%);">
        <span style="font-size: 11px; letter-spacing: 2px; text-transform: uppercase; color: #d4af37; font-weight: bold;">Fresh Cut Barbershop</span>
        <h1 style="margin: 12px 0 0; font-size: 20px; font-weight: bold; color: #ffffff;">${title}</h1>
      </td>
    </tr>
    <tr>
      <td style="padding: 28px;">
        <p style="font-size: 14px; line-height: 1.6; margin: 0 0 20px; color: #c4c0be;">
          Cześć <strong>${params.customerName}</strong>,<br>
          ${is24h ? "Przypominamy o zaplanowanej wizycie na jutro." : "Już za 2 godziny spotykamy się w salonie."} Przygotowaliśmy dla Ciebie stanowisko i czekamy na Twój przyjazd!
        </p>

        <div style="background-color: #1f1d1d; border-radius: 12px; border: 1px solid #332f2e; padding: 20px; margin-bottom: 24px;">
          <table width="100%" cellpadding="6" cellspacing="0" style="font-size: 13px; color: #e4e2e2;">
            <tr>
              <td style="color: #9e9a98; width: 35%;">Termin:</td>
              <td style="font-weight: bold; color: #d4af37;">${params.dateTimeStr}</td>
            </tr>
            <tr>
              <td style="color: #9e9a98;">Barber:</td>
              <td style="font-weight: bold;">${params.barberName}</td>
            </tr>
            <tr>
              <td style="color: #9e9a98;">Usługi:</td>
              <td>${params.serviceNames}</td>
            </tr>
            <tr>
              <td style="color: #9e9a98;">Do zapłaty:</td>
              <td style="font-weight: bold; color: #ffffff;">${params.totalPrice.toFixed(2)} zł</td>
            </tr>
            ${address ? `<tr>
              <td style="color: #9e9a98;">Lokalizacja:</td>
              <td>${address}</td>
            </tr>` : ""}
          </table>
        </div>

        <div style="text-align: center; margin-top: 24px;">
          <a href="${appUrl}/profile/appointments" style="display: inline-block; background-color: #d4af37; color: #0d0c0c; font-weight: bold; font-size: 13px; text-decoration: none; padding: 12px 28px; border-radius: 10px; text-transform: uppercase; letter-spacing: 0.5px;">
            Zobacz Moje Wizyty
          </a>
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding: 20px 28px; background-color: #111010; border-top: 1px solid #222020; text-align: center; font-size: 11px; color: #7d7977;">
        ${salonName}${address ? ` &bull; ${address}` : ""}${params.salon?.phone ? ` &bull; Tel: ${esc(params.salon.phone)}` : ""}<br>
        Jeśli musisz zmienić termin lub odwołać wizytę, zrób to w profilu minimum 2h przed rozpoczęciem.
      </td>
    </tr>
  </table>
</body>
</html>
    `.trim();
}

/**
 * Główny silnik procesowania przypomnień o wizytach (Cron).
 * Skanuje nadchodzące rezerwacje w oknach 24h i 2h przed terminem,
 * weryfikuje reguły (e-mail, in-app), eliminuje duplikaty przez NotificationDeliveryLog
 * i rozsyła powiadomienia.
 */
export async function processAppointmentReminders(
    options: ProcessRemindersOptions = {}
): Promise<ProcessRemindersResult> {
    const now = options.targetTime ? new Date(options.targetTime) : new Date();
    const rules = await loadReminderRules();
    const profile = await getPublicSalonProfile().catch(() => null);
    const salon = profile ? { name: profile.name, address: `${profile.addressStreet}, ${profile.addressPostalCode} ${profile.addressCity}`, phone: profile.phone } : null;

    const windowStart24h = new Date(now.getTime() + 23 * 60 * 60 * 1000);
    const windowEnd24h = new Date(now.getTime() + 25 * 60 * 60 * 1000);

    const hoursBefore = rules.reminderHoursBefore || 2;
    const windowStart2h = new Date(now.getTime() + (hoursBefore - 0.35) * 60 * 60 * 1000);
    const windowEnd2h = new Date(now.getTime() + (hoursBefore + 0.35) * 60 * 60 * 1000);

    const reservations = await prisma.reservation.findMany({
        where: {
            status: "CONFIRMED",
            startTime: options.forceAll
                ? { gte: now }
                : {
                    gte: windowStart2h < windowStart24h ? windowStart2h : windowStart24h,
                    lte: windowEnd24h,
                },
        },
        include: {
            user: {
                select: {
                    id: true,
                    fullName: true,
                    email: true,
                },
            },
            barber: {
                select: {
                    id: true,
                    name: true,
                },
            },
            services: {
                include: {
                    service: {
                        select: {
                            name: true,
                        },
                    },
                },
            },
        },
        orderBy: { startTime: "asc" },
    });

    let reminders24hCount = 0;
    let reminders2hCount = 0;
    let skippedCount = 0;
    const details: ReminderItemDetail[] = [];

    for (const res of reservations) {
        const startTime = new Date(res.startTime);
        const timeDiffMs = startTime.getTime() - now.getTime();
        const timeDiffHours = timeDiffMs / (1000 * 60 * 60);

        let reminderType: "24H" | "2H" | null = null;
        if (options.forceAll) {
            reminderType = timeDiffHours >= 12 ? "24H" : "2H";
        } else if (startTime >= windowStart24h && startTime <= windowEnd24h) {
            reminderType = "24H";
        } else if (startTime >= windowStart2h && startTime <= windowEnd2h) {
            reminderType = "2H";
        }

        if (!reminderType) {
            skippedCount++;
            continue;
        }

        const customerName = res.user?.fullName || "Kliencie";
        const email = res.user?.email || null;
        const userId = res.userId;

        const barberName = res.barber.name;
        const serviceNames = res.services.map((s) => s.service.name).join(", ") || "Wizyta barberska";
        const totalPrice = Number(res.totalPrice);
        const { timeStr, fullStr } = formatAppointmentDateTime(startTime);

        const expectedChannels = [
            `EMAIL_REMINDER_${reminderType}`,
            `IN_APP_REMINDER_${reminderType}`,
        ];

        const existingLogs = await prisma.notificationDeliveryLog.findMany({
            where: {
                referenceId: res.id,
                channel: { in: expectedChannels },
                status: { in: ["SENT", "DELIVERED", "BOUNCED", "COMPLAINED"] },
            },
            select: { channel: true },
        });

        const alreadyDelivered = new Set(existingLogs.map((l) => l.channel));
        const channelsSent: string[] = [];
        const channelsSkipped: string[] = [];

        const emailChannel = `EMAIL_REMINDER_${reminderType}`;
        if (rules.sendEmailConfirmations && email) {
            if (!alreadyDelivered.has(emailChannel)) {
                const subject = reminderType === "24H"
                    ? `Fresh Cut: Przypomnienie o wizycie jutro o ${timeStr}`
                    : `Fresh Cut: Twoja wizyta rozpoczyna się za 2 godziny (${timeStr})`;

                const html = generateReminderEmailHtml({
                    customerName,
                    barberName,
                    serviceNames,
                    totalPrice,
                    dateTimeStr: fullStr,
                    salon,
                    reminderType,
                });

                const emailRes = await sendEmail({ to: email, subject, html });

                await prisma.notificationDeliveryLog.create({
                    data: {
                        referenceId: res.id,
                        userId,
                        channel: emailChannel,
                        recipient: email,
                        status: emailRes.success ? "SENT" : "FAILED",
                        error: emailRes.error || null,
                        providerMessageId: emailRes.messageId,
                        metadata: {
                            provider: emailRes.provider,
                            messageId: emailRes.messageId,
                            reminderType,
                        },
                    },
                });

                if (emailRes.success) channelsSent.push(emailChannel);
            } else {
                channelsSkipped.push(`${emailChannel} (already_sent)`);
            }
        } else {
            channelsSkipped.push(`${emailChannel} (disabled_or_no_email)`);
        }

        const inAppChannel = `IN_APP_REMINDER_${reminderType}`;
        if (rules.sendInAppAlerts && userId) {
            if (!alreadyDelivered.has(inAppChannel)) {
                const inAppTitle = reminderType === "24H"
                    ? "Przypomnienie: Twoja wizyta już jutro!"
                    : "Przypomnienie: Twoja wizyta za 2 godziny!";
                const inAppMessage = `Czekamy na Ciebie o ${timeStr} u barbera ${barberName}. Usługi: ${serviceNames}.`;

                await prisma.notification.create({
                    data: {
                        userId,
                        title: inAppTitle,
                        message: inAppMessage,
                        type: "APPOINTMENT",
                        linkUrl: "/profile/appointments",
                    },
                });

                await prisma.notificationDeliveryLog.create({
                    data: {
                        referenceId: res.id,
                        userId,
                        channel: inAppChannel,
                        recipient: userId,
                        status: "DELIVERED",
                        metadata: { reminderType },
                    },
                });

                channelsSent.push(inAppChannel);
            } else {
                channelsSkipped.push(`${inAppChannel} (already_sent)`);
            }
        } else {
            channelsSkipped.push(`${inAppChannel} (disabled_or_guest)`);
        }

        if (reminderType === "24H") {
            reminders24hCount++;
        } else {
            reminders2hCount++;
        }

        details.push({
            reservationId: res.id,
            customerName,
            startTime: startTime.toISOString(),
            type: reminderType,
            channelsSent,
            channelsSkipped,
        });
    }

    return {
        processedCount: details.length,
        reminders24hCount,
        reminders2hCount,
        skippedCount,
        details,
    };
}
