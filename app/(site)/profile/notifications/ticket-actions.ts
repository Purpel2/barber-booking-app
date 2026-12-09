"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/utils/supabase/server";
import { consumeRateLimit, rateLimitKey } from "@/lib/security/rate-limit";
import { hasUnreadSalonReply, nextInquiryStatus, normalizeInquiryStatus, validateInquiryBody, type InquiryStatus } from "@/lib/support/inquiry-status";
import { ticketLabel } from "@/lib/support/ticket-number";

export interface MyTicketMessage {
    id: string;
    authorRole: "CLIENT" | "SALON";
    body: string;
    createdAt: string;
}

export interface MyTicket {
    id: string;
    number: string;
    subject: string;
    status: InquiryStatus;
    createdAt: string;
    updatedAt: string;
    closedBy: "CLIENT" | "SALON" | null;
    unread: boolean;
    messages: MyTicketMessage[];
}

const PER_USER = { limit: 20, windowMs: 3_600_000 };

async function currentUser() {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    return prisma.user.findUnique({ where: { id: user.id }, select: { id: true, email: true, deletedAt: true } });
}

/** Zgłoszenia klienta, łącznie z tymi wysłanymi z jego adresu e-mail przed założeniem konta. */
export async function getMyTicketsAction(): Promise<MyTicket[]> {
    const me = await currentUser();
    if (!me || me.deletedAt) return [];
    if (me.email) {
        await prisma.contactInquiry.updateMany({ where: { userId: null, email: { equals: me.email, mode: "insensitive" } }, data: { userId: me.id } });
    }
    const rows = await prisma.contactInquiry.findMany({
        where: { userId: me.id },
        orderBy: { updatedAt: "desc" },
        take: 100,
        include: { messages: { orderBy: { createdAt: "asc" }, select: { id: true, authorRole: true, body: true, createdAt: true } } },
    });
    return rows.map((r) => ({
        id: r.id,
        number: ticketLabel(r.number),
        subject: r.subject,
        status: normalizeInquiryStatus(r.status),
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        closedBy: r.closedBy === "CLIENT" || r.closedBy === "SALON" ? r.closedBy : null,
        unread: hasUnreadSalonReply(r.messages, r.clientLastReadAt),
        messages: [
            { id: `${r.id}-first`, authorRole: "CLIENT" as const, body: r.message, createdAt: r.createdAt.toISOString() },
            ...r.messages.map((m) => ({ id: m.id, authorRole: m.authorRole === "SALON" ? ("SALON" as const) : ("CLIENT" as const), body: m.body, createdAt: m.createdAt.toISOString() })),
        ],
    }));
}

async function ownTicket(id: string) {
    const me = await currentUser();
    if (!me || me.deletedAt) return { error: "Zaloguj się, aby zobaczyć zgłoszenie." } as const;
    const ticket = await prisma.contactInquiry.findFirst({ where: { id, userId: me.id }, select: { id: true, status: true } });
    if (!ticket) return { error: "Nie znaleziono zgłoszenia." } as const;
    return { me, ticket } as const;
}

/** Dopisanie wiadomości – także do zamkniętej sprawy (wraca do salonu jako „Nowe”). */
export async function replyToMyTicketAction(id: string, text: string): Promise<{ success?: boolean; error?: string }> {
    const own = await ownTicket(id);
    if ("error" in own) return { error: own.error };
    const v = validateInquiryBody(text);
    if ("error" in v) return { error: v.error };
    const rl = await consumeRateLimit(rateLimitKey("ticket-reply", own.me.id), PER_USER.limit, PER_USER.windowMs);
    if (!rl.allowed) return { error: `Wysłano już wiele wiadomości. Spróbuj za ${Math.ceil(rl.retryAfterSeconds / 60)} min.` };
    const now = new Date();
    await prisma.$transaction([
        prisma.inquiryMessage.create({ data: { inquiryId: id, authorRole: "CLIENT", authorId: own.me.id, body: v.body, createdAt: now } }),
        prisma.contactInquiry.update({
            where: { id },
            data: { status: nextInquiryStatus(normalizeInquiryStatus(own.ticket.status), "CLIENT_MESSAGE"), closedAt: null, closedBy: null, clientLastReadAt: now },
        }),
    ]);
    revalidatePath("/profile/notifications");
    revalidatePath("/admin/communications");
    return { success: true };
}

/** Zamknięcie sprawy przez klienta. */
export async function closeMyTicketAction(id: string): Promise<{ success?: boolean; error?: string }> {
    const own = await ownTicket(id);
    if ("error" in own) return { error: own.error };
    await prisma.contactInquiry.update({ where: { id }, data: { status: "CLOSED", closedAt: new Date(), closedBy: "CLIENT" } });
    revalidatePath("/profile/notifications");
    revalidatePath("/admin/communications");
    return { success: true };
}

/** Otwarcie wątku – odpowiedzi salonu przeczytane. */
export async function markMyTicketReadAction(id: string): Promise<void> {
    const own = await ownTicket(id);
    if ("error" in own) return;
    await prisma.contactInquiry.update({ where: { id }, data: { clientLastReadAt: new Date() } });
}
