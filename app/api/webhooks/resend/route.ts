import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { deliveryStatusForResendEvent, verifyResendSignature } from "@/lib/notifications/resend-webhook";

/**
 * Webhook Resend: aktualizuje NotificationDeliveryLog po `providerMessageId`.
 * Zdarzenia: delivered → DELIVERED, bounced → BOUNCED, complained → COMPLAINED (i wypisanie z e-maili marketingowych), failed → FAILED.
 * Konfiguracja: Resend → Webhooks → `<APP_URL>/api/webhooks/resend`, sekret podpisu w RESEND_WEBHOOK_SECRET.
 */
export async function POST(req: NextRequest) {
    const secret = process.env.RESEND_WEBHOOK_SECRET?.trim();
    if (!secret) {
        console.error("[resend-webhook] RESEND_WEBHOOK_SECRET nie jest ustawiony — zdarzenie odrzucone.");
        return NextResponse.json({ error: "Webhook nieskonfigurowany." }, { status: 503 });
    }

    const body = await req.text();
    const valid = verifyResendSignature({
        secret,
        id: req.headers.get("svix-id"),
        timestamp: req.headers.get("svix-timestamp"),
        signature: req.headers.get("svix-signature"),
        body,
    });
    if (!valid) return NextResponse.json({ error: "Nieprawidłowy podpis." }, { status: 401 });

    let event: { type?: string; data?: { email_id?: string; bounce?: { message?: string; type?: string } } };
    try {
        event = JSON.parse(body);
    } catch {
        return NextResponse.json({ error: "Nieprawidłowe dane." }, { status: 400 });
    }

    const status = event.type ? deliveryStatusForResendEvent(event.type) : null;
    const emailId = event.data?.email_id;
    if (!status || !emailId) return NextResponse.json({ received: true, ignored: true });

    const where =
        status === "DELIVERED"
            ? { providerMessageId: emailId, status: { in: ["SENT", "DELIVERED", "QUEUED", "PROCESSING"] } }
            : { providerMessageId: emailId };
    const error = status === "BOUNCED" ? `Odbicie: ${event.data?.bounce?.type ?? ""} ${event.data?.bounce?.message ?? ""}`.trim() : status === "COMPLAINED" ? "Odbiorca oznaczył wiadomość jako spam" : undefined;
    const updated = await prisma.notificationDeliveryLog.updateMany({ where, data: { status, ...(error ? { error } : {}) } });

    if (status === "COMPLAINED") {
        const log = await prisma.notificationDeliveryLog.findFirst({ where: { providerMessageId: emailId }, select: { userId: true } });
        if (log?.userId) {
            await prisma.user.updateMany({ where: { id: log.userId }, data: { marketingEmailConsent: false, reviewEmailConsent: false, marketingOptOutAt: new Date() } });
        }
    }
    return NextResponse.json({ received: true, updated: updated.count });
}
