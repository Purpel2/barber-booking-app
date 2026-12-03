"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { directMessageEmailHtml } from "@/lib/notifications/email-layout";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";
import { matchInquiriesToClients, phoneKey, emailKey, type MatchedClient } from "@/lib/clients/inquiry-match";
import { nextInquiryStatus, normalizeInquiryStatus, validateInquiryBody, type InquiryStatus } from "@/lib/support/inquiry-status";
import { ticketLabel } from "@/lib/support/ticket-number";

export interface InboxMessage {
    id: string;
    authorRole: "CLIENT" | "SALON";
    body: string;
    createdAt: string;
}

export interface InboxItem {
    id: string;
    number: string;
    name: string;
    email: string;
    phone: string | null;
    subject: string;
    message: string;
    reply: string | null;
    status: InquiryStatus;
    createdAt: string;
    repliedAt: string | null;
    closedAt: string | null;
    closedBy: "CLIENT" | "SALON" | null;
    messages: InboxMessage[];
    linkedToAccount: boolean;
    matchedClient: MatchedClient | null;
}

const appOrigin = () => process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const ticketUrl = async (id: string) => `${appOrigin()}/profile/notifications?tab=zgloszenia&id=${encodeURIComponent(id)}`;

/** Zgłoszenia (ostatnio aktywne pierwsze). */
export async function getInboxAction(): Promise<InboxItem[]> {
    await assertPermission("MANAGE_COMMUNICATIONS");
    const rows = await prisma.contactInquiry.findMany({
        orderBy: { updatedAt: "desc" },
        take: 300,
        include: {
            user: { select: { id: true, fullName: true } },
            messages: { orderBy: { createdAt: "asc" }, select: { id: true, authorRole: true, body: true, createdAt: true } },
        },
    });
    const unlinked = rows.filter((r) => !r.user);
    const emails = [...new Set(unlinked.map((r) => emailKey(r.email)).filter((e): e is string => !!e))];
    const phones = [...new Set(unlinked.map((r) => phoneKey(r.phone)).filter((p): p is string => !!p))];
    const candidates =
        emails.length + phones.length === 0
            ? []
            : await prisma.user.findMany({
                  where: {
                      deletedAt: null,
                      role: "USER",
                      OR: [
                          ...(emails.length ? [{ email: { in: emails, mode: "insensitive" as const } }] : []),
                          ...phones.map((p) => ({ phoneBody: { endsWith: p } })),
                      ],
                  },
                  select: { id: true, fullName: true, email: true, phoneBody: true, isGuest: true },
                  take: 1000,
              });
    const matches = matchInquiriesToClients(unlinked, candidates);
    return rows.map((r) => ({
        id: r.id,
        number: ticketLabel(r.number),
        name: r.name,
        email: r.email,
        phone: r.phone,
        subject: r.subject,
        message: r.message,
        reply: r.reply,
        status: normalizeInquiryStatus(r.status),
        createdAt: r.createdAt.toISOString(),
        repliedAt: r.repliedAt?.toISOString() ?? null,
        closedAt: r.closedAt?.toISOString() ?? null,
        closedBy: r.closedBy === "CLIENT" || r.closedBy === "SALON" ? r.closedBy : null,
        messages: (r.messages ?? []).map((m) => ({ id: m.id, authorRole: m.authorRole === "CLIENT" ? "CLIENT" : "SALON", body: m.body, createdAt: m.createdAt.toISOString() })),
        linkedToAccount: Boolean(r.user),
        matchedClient: r.user ? { id: r.user.id, fullName: r.user.fullName } : matches.get(r.id) ?? null,
    }));
}

/** Odpowiedź salonu: wiadomość w wątku + powiadomienie w aplikacji (konto) + e-mail; status ANSWERED. */
export async function replyToInquiryAction(inquiryId: string, replyText: string): Promise<{ error?: string; success?: boolean; emailed?: boolean; inApp?: boolean }> {
    const admin = await assertPermission("MANAGE_COMMUNICATIONS");
    const v = validateInquiryBody(replyText);
    if ("error" in v) return { error: v.error };
    if (v.body.length < 5) return { error: "Odpowiedź musi mieć co najmniej 5 znaków." };
    const reply = v.body;

    const inquiry = await prisma.contactInquiry.findUnique({ where: { id: inquiryId } });
    if (!inquiry) return { error: "Nie znaleziono wiadomości." };

    const salon = await getPublicSalonProfile().catch(() => null);
    const threadUrl = inquiry.userId ? await ticketUrl(inquiryId) : null;
    const mail = await sendEmail({
        to: inquiry.email,
        subject: `Re: [${ticketLabel(inquiry.number)}] ${inquiry.subject}`,
        replyTo: threadUrl ? undefined : salon?.email || undefined,
        text: threadUrl
            ? `${reply}\n\n— ${salon?.name ?? "Fresh Cut Barbershop"}\nOdpowiedz lub zamknij sprawę: ${threadUrl}`
            : `${reply}\n\n— ${salon?.name ?? "Fresh Cut Barbershop"}\nOdpowiedz na tę wiadomość, aby kontynuować rozmowę.\n\n> ${inquiry.message.split("\n").join("\n> ")}`,
        html: directMessageEmailHtml({ heading: `Re: [${ticketLabel(inquiry.number)}] ${inquiry.subject}`, body: reply, salon, quote: inquiry.message, threadUrl }),
    });
    if (!mail.success && !threadUrl) return { error: `Nie udało się wysłać e-maila: ${mail.error ?? "błąd dostawcy"}. Odpowiedź nie została zapisana.` };

    const now = new Date();
    await prisma.$transaction([
        prisma.inquiryMessage.create({ data: { inquiryId, authorRole: "SALON", authorId: admin.id, body: reply, createdAt: now } }),
        prisma.contactInquiry.update({
            where: { id: inquiryId },
            data: { reply, status: nextInquiryStatus(normalizeInquiryStatus(inquiry.status), "SALON_REPLY"), repliedAt: now, repliedById: admin.id, closedAt: null, closedBy: null },
        }),
        ...(inquiry.userId
            ? [
                  prisma.notification.create({
                      data: {
                          userId: inquiry.userId,
                          title: `Odpowiedź salonu ${ticketLabel(inquiry.number)}: ${inquiry.subject}`.slice(0, 160),
                          message: reply.length > 240 ? `${reply.slice(0, 240)}…` : reply,
                          type: "ANNOUNCEMENT",
                          linkUrl: `/profile/notifications?tab=zgloszenia&id=${inquiryId}`,
                      },
                  }),
              ]
            : []),
    ]);
    if (mail.success) {
        try {
            await prisma.notificationDeliveryLog.create({
                data: { referenceId: inquiryId, channel: "EMAIL_INQUIRY_REPLY", recipient: inquiry.email, status: "SENT", providerMessageId: mail.messageId, metadata: { provider: mail.provider, by: admin.id } },
            });
        } catch {
        }
    }
    await recordAuditLog({ userId: admin.id, action: "CONTACT_INQUIRY_ANSWERED", entity: "ContactInquiry", entityId: inquiryId });
    revalidatePath("/admin/communications");
    return { success: true, emailed: mail.success, inApp: Boolean(inquiry.userId) };
}

/** Zamknięcie sprawy przez salon (klient dostaje powiadomienie; może ją otworzyć, dopisując wiadomość). */
export async function closeInquiryAction(inquiryId: string): Promise<{ error?: string; success?: boolean }> {
    const admin = await assertPermission("MANAGE_COMMUNICATIONS");
    const inquiry = await prisma.contactInquiry.findUnique({ where: { id: inquiryId }, select: { id: true, number: true, userId: true, subject: true, status: true } });
    if (!inquiry) return { error: "Nie znaleziono wiadomości." };
    if (normalizeInquiryStatus(inquiry.status) === "CLOSED") return { success: true };
    await prisma.$transaction([
        prisma.contactInquiry.update({ where: { id: inquiryId }, data: { status: "CLOSED", closedAt: new Date(), closedBy: "SALON" } }),
        ...(inquiry.userId
            ? [
                  prisma.notification.create({
                      data: {
                          userId: inquiry.userId,
                          title: `Sprawa ${ticketLabel(inquiry.number)} zamknięta: ${inquiry.subject}`.slice(0, 160),
                          message: "Salon zamknął zgłoszenie. Jeśli coś jeszcze jest do wyjaśnienia, dopisz wiadomość — sprawa wróci do salonu.",
                          type: "ANNOUNCEMENT",
                          linkUrl: `/profile/notifications?tab=zgloszenia&id=${inquiryId}`,
                      },
                  }),
              ]
            : []),
    ]);
    await recordAuditLog({ userId: admin.id, action: "CONTACT_INQUIRY_CLOSED", entity: "ContactInquiry", entityId: inquiryId });
    revalidatePath("/admin/communications");
    return { success: true };
}

/** Archiwizacja / przywrócenie (przywrócenie wraca do „Nowe” albo „Odpowiedziane” — kto pisał ostatni). */
export async function setInquiryStatusAction(inquiryId: string, status: InquiryStatus) {
    const admin = await assertPermission("MANAGE_COMMUNICATIONS");
    await prisma.contactInquiry.update({ where: { id: inquiryId }, data: { status } });
    await recordAuditLog({ userId: admin.id, action: `CONTACT_INQUIRY_${status}`, entity: "ContactInquiry", entityId: inquiryId });
    revalidatePath("/admin/communications");
    return { success: true };
}
