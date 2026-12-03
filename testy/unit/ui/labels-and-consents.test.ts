import { describe, it, expect } from "vitest";
import { ticketLabel } from "@/lib/support/ticket-number";
import { paymentBadgeFor } from "@/lib/ui/status-tones";
import { reviewPromptSkipReason } from "@/lib/reviews/prompt-policy";

const NOW = new Date("2026-11-30T14:00:00Z");

describe("Etykiety zgłoszeń i płatności, zgoda na prośbę o opinię", () => {
    it("numer zgłoszenia", () => {
        expect(ticketLabel(42)).toBe("#0042");
        expect(ticketLabel(12345)).toBe("#12345");
    });
    it("płatność w salonie: „Do zapłaty” vs „Opłacono” — ten sam kształt etykiety", () => {
        expect(paymentBadgeFor("ON_SITE", "PENDING").label).toBe("Do zapłaty w salonie");
        expect(paymentBadgeFor("ON_SITE", "PAID").label).toBe("Opłacono w salonie");
    });
    it("prośba o opinię wymaga osobnej zgody (nie wystarczy zgoda na oferty)", () => {
        const base = { hasEmail: true, optedOut: false, reviewsCount: 0, lastReviewPromptAt: null, refunded: false, now: NOW };
        expect(reviewPromptSkipReason({ ...base, reviewEmailConsent: false })).toBe("NO_CONSENT");
        expect(reviewPromptSkipReason({ ...base, reviewEmailConsent: true })).toBeNull();
    });
});
