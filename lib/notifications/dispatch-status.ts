export type DispatchProvider = "RESEND" | "MOCK" | "NONE";

export interface DispatchResult {
    success: boolean;
    provider: DispatchProvider;
    messageId: string | null;
    error?: string;
    skipped?: boolean;
}

export const NOT_CONFIGURED = "NOT_CONFIGURED";

/** MOCK dozwolony tylko poza produkcją (dev, test) i tylko gdy brak klucza. */
export function mockAllowed(env: Record<string, string | undefined> = process.env): boolean {
    return env.NODE_ENV !== "production";
}

/** Status do NotificationDeliveryLog dla wyniku wysyłki. */
export function deliveryStatusOf(res: Pick<DispatchResult, "success" | "skipped">): "SENT" | "SKIPPED" | "FAILED" {
    if (res.skipped) return "SKIPPED";
    return res.success ? "SENT" : "FAILED";
}

/** Treść błędu jako tekst. */
export function errorMessage(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}
