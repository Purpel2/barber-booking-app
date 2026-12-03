export const REVIEW_PROMPT_COOLDOWN_DAYS = 180;

export type ReviewPromptSkip = "NO_CONSENT" | "ALREADY_REVIEWED" | "COOLDOWN" | "REFUNDED";

/** Powód pominięcia prośby o opinię (brak zgody, rezygnacja, opinia już wystawiona, odstęp, zwrot) albo null. */
export function reviewPromptSkipReason(input: {
    hasEmail: boolean;
    reviewEmailConsent: boolean;
    optedOut: boolean;
    reviewsCount: number;
    lastReviewPromptAt: Date | null;
    refunded: boolean;
    now: Date;
    cooldownDays?: number;
}): ReviewPromptSkip | null {
    if (!input.hasEmail || !input.reviewEmailConsent || input.optedOut) return "NO_CONSENT";
    if (input.reviewsCount > 0) return "ALREADY_REVIEWED";
    if (input.refunded) return "REFUNDED";
    const cooldownMs = (input.cooldownDays ?? REVIEW_PROMPT_COOLDOWN_DAYS) * 86_400_000;
    if (input.lastReviewPromptAt && input.now.getTime() - input.lastReviewPromptAt.getTime() < cooldownMs) return "COOLDOWN";
    return null;
}
