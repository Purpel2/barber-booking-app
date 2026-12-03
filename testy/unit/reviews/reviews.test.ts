import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { buildReviewPromptMessage } from "@/lib/cron/review-prompts";
import { fillReviewTemplate, REVIEW_REPLY_TEMPLATES } from "@/lib/cms/review-reply-templates";

describe("Opinie", () => {
    it("prośba o opinię (e-mail, tekst) zawiera link Google i rezygnację", () => {
        const msg = buildReviewPromptMessage({ firstName: "Jan", barberName: "Kuba", reviewUrl: "https://g.page/r/x/review", unsubscribeUrl: "https://fc.pl/u/t" });
        expect(msg).toContain("Jan, dziękujemy");
        expect(msg).toContain("https://g.page/r/x/review");
        expect(msg).toContain("Rezygnacja: https://fc.pl/u/t");
    });
    it("szablony odpowiedzi mają treść i podstawiają imię", () => {
        expect(REVIEW_REPLY_TEMPLATES.length).toBeGreaterThanOrEqual(4);
        const out = fillReviewTemplate(REVIEW_REPLY_TEMPLATES[0].text, { firstName: "Jan", barberName: "Kuba" });
        expect(out).toContain("Jan");
        expect(out).toContain("Kuba");
        expect(out).not.toMatch(/\{imie\}|\{barber\}/);
    });
});
