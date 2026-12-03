import { NOT_CONFIGURED, errorMessage, mockAllowed, type DispatchResult } from "./dispatch-status";

export interface SendEmailParams {
    to: string;
    subject: string;
    html: string;
    text?: string;
    headers?: Record<string, string>;
    replyTo?: string;
}

export type EmailDispatchResult = DispatchResult;

/** Wysyła e-mail przez Resend; bez klucza API w środowisku testowym zwraca symulowany wynik, w pozostałych błąd konfiguracji. */
export async function sendEmail(params: SendEmailParams): Promise<EmailDispatchResult> {
    const key = process.env.RESEND_API_KEY?.trim();

    if (!key) {
        if (mockAllowed()) {
            return { success: true, provider: "MOCK", messageId: `mock-email-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` };
        }
        console.error("[EmailDispatcher] RESEND_API_KEY nie jest ustawiony — e-mail nie został wysłany.");
        return { success: false, provider: "NONE", messageId: null, error: NOT_CONFIGURED };
    }

    try {
        const res = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
            body: JSON.stringify({
                from: process.env.EMAIL_FROM || "Fresh Cut Barbershop <powiadomienia@freshcut.pl>",
                to: [params.to],
                subject: params.subject,
                html: params.html,
                text: params.text || params.subject,
                ...(params.headers ? { headers: params.headers } : {}),
                ...(params.replyTo ? { reply_to: params.replyTo } : {}),
            }),
        });
        const raw = await res.text();
        let data: { id?: string; message?: string; name?: string } = {};
        try {
            data = raw ? JSON.parse(raw) : {};
        } catch {
        }
        if (!res.ok || !data.id) {
            const error = `Resend ${res.status}: ${data.message ?? data.name ?? raw.slice(0, 200)}`;
            console.warn("[EmailDispatcher]", error);
            return { success: false, provider: "RESEND", messageId: null, error };
        }
        return { success: true, provider: "RESEND", messageId: data.id };
    } catch (err) {
        console.error("[EmailDispatcher] Błąd połączenia z dostawcą e-mail:", err);
        return { success: false, provider: "RESEND", messageId: null, error: errorMessage(err) };
    }
}
