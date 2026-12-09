"use server";

import { prisma } from "@/lib/prisma";
import { clientIp, consumeRateLimit, rateLimitKey } from "@/lib/security/rate-limit";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { transactionalEmailHtml } from "@/lib/notifications/email-layout";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";
import { createClient } from "@/utils/supabase/server";
import { ticketLabel } from "@/lib/support/ticket-number";
import { notifyAdmins } from "@/lib/finance/staff-alerts";

export interface ContactFormData {
    name: string;
    email: string;
    phone?: string;
    subject: string;
    message: string;
    website?: string;
    startedAt?: number;
}

const LIMITS = { name: 80, email: 254, subject: 120, message: 2000 } as const;
const PHONE_RE = /^\+?[0-9][0-9 ()-]{7,18}$/;
const MIN_FILL_MS = 3_000;
const PER_IP = { limit: 5, windowMs: 3_600_000 };
const PER_RECIPIENT = { limit: 3, windowMs: 86_400_000 };

const OK = {
    success: true,
    message: "Dziękujemy! Twoja wiadomość została wysłana. Skontaktujemy się z Tobą najszybciej jak to możliwe.",
} as const;

/**
 * Formularz kontaktowy: walidacja i limity długości, honeypot + minimalny czas wypełnienia (boty dostają
 * udawany sukces), limit 5 zapytań/h na IP, zapis ContactInquiry i automatyczne potwierdzenie e-mailem.
 */
export async function sendContactMessage(data: ContactFormData): Promise<{ success: boolean; message: string }> {
    try {
        if ((data.website ?? "").trim() !== "") return OK;
        if (typeof data.startedAt === "number" && Date.now() - data.startedAt < MIN_FILL_MS) return OK;

        const name = (data.name ?? "").trim();
        const email = (data.email ?? "").trim().toLowerCase();
        const phone = (data.phone ?? "").trim();
        const subject = (data.subject ?? "").trim();
        const message = (data.message ?? "").trim();

        if (name.length < 2 || name.length > LIMITS.name) return { success: false, message: `Imię i nazwisko: od 2 do ${LIMITS.name} znaków.` };
        if (email.length > LIMITS.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { success: false, message: "Proszę podać poprawny adres e-mail." };
        if (phone && !PHONE_RE.test(phone)) return { success: false, message: "Numer telefonu może zawierać cyfry, spacje i znak „+” (9–19 znaków)." };
        if (subject.length < 3 || subject.length > LIMITS.subject) return { success: false, message: `Temat: od 3 do ${LIMITS.subject} znaków.` };
        if (message.length < 10 || message.length > LIMITS.message) return { success: false, message: `Wiadomość: od 10 do ${LIMITS.message} znaków.` };

        const ip = await clientIp();
        const rl = await consumeRateLimit(rateLimitKey("contact-ip", ip), PER_IP.limit, PER_IP.windowMs);
        if (!rl.allowed) {
            return { success: false, message: `Wysłano już kilka wiadomości. Spróbuj ponownie za ${Math.ceil(rl.retryAfterSeconds / 60)} min albo zadzwoń do salonu.` };
        }

        const userId = await currentClientId();
        const created = await prisma.contactInquiry.create({
            data: { name, email, phone: phone || null, subject, message, status: "NEW", userId },
            select: { number: true },
        });
        const ticket = ticketLabel(created.number);
        await notifyAdmins(prisma, {
            title: `Nowe zgłoszenie ${ticket}`,
            message: `${name}: ${subject}`,
            linkUrl: "/admin/communications",
        }).catch((err: unknown) => console.error("[contact] Powiadomienie administratorów:", err));

        const perRecipient = await consumeRateLimit(rateLimitKey("contact-autoreply", email), PER_RECIPIENT.limit, PER_RECIPIENT.windowMs);
        if (perRecipient.allowed) {
            const salon = await getPublicSalonProfile().catch(() => null);
            const res = await sendEmail({
                to: email,
                subject: `Otrzymaliśmy Twoją wiadomość [${ticket}] – Fresh Cut`,
                text: `Cześć ${name},\n\nOtrzymaliśmy Twoją wiadomość („${subject}”), numer zgłoszenia ${ticket}. Odpowiemy zwykle w ciągu 24 godzin.\n\n– Fresh Cut Barbershop`,
                html: transactionalEmailHtml({
                    heading: "Otrzymaliśmy Twoją wiadomość",
                    intro: `Cześć ${name}, dziękujemy za kontakt. Odpowiemy zwykle w ciągu 24 godzin. Jeśli sprawa jest pilna, zadzwoń do salonu.`,
                    rows: [
                        ["Numer zgłoszenia", ticket],
                        ["Temat", subject],
                        ["Wiadomość", message.length > 300 ? `${message.slice(0, 300)}…` : message],
                    ],
                    salon,
                }),
            });
            if (!res.success && !res.skipped) console.warn("[contact] Auto-odpowiedź nie została wysłana:", res.error);
        }

        return userId
            ? { success: true, message: "Dziękujemy! Wiadomość wysłana – odpowiedź salonu zobaczysz w profilu: Wiadomości, zakładka „Moje zgłoszenia”." }
            : OK;
    } catch (err: unknown) {
        console.error("Błąd sendContactMessage:", err);
        return { success: false, message: "Wystąpił nieoczekiwany błąd podczas wysyłania wiadomości. Spróbuj ponownie później." };
    }
}

async function currentClientId(): Promise<string | null> {
    try {
        const supabase = await createClient();
        const {
            data: { user },
        } = await supabase.auth.getUser();
        if (!user) return null;
        const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { id: true, deletedAt: true } });
        return dbUser && !dbUser.deletedAt ? dbUser.id : null;
    } catch {
        return null;
    }
}
