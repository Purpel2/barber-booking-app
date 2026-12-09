import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { buildReviewPromptMessage } from "@/lib/cron/review-prompts";
import { fillReviewTemplate, splitTemplatesForRating, validateReplyTemplate, type ReviewReplyTemplateItem } from "@/lib/cms/review-reply-templates";

describe("Opinie", () => {
    it("prośba o opinię (e-mail, tekst) zawiera link Google i rezygnację", () => {
        const msg = buildReviewPromptMessage({ firstName: "Jan", barberName: "Kuba", reviewUrl: "https://g.page/r/x/review", unsubscribeUrl: "https://fc.pl/u/t" });
        expect(msg).toContain("Jan, dziękujemy");
        expect(msg).toContain("https://g.page/r/x/review");
        expect(msg).toContain("Rezygnacja: https://fc.pl/u/t");
    });
    it("formułka podstawia imię klienta i barbera", () => {
        const out = fillReviewTemplate("{imie}, dziękujemy! {barber} się ucieszy, {imie}.", { firstName: "Jan", barberName: "Kuba" });
        expect(out).toBe("Jan, dziękujemy! Kuba się ucieszy, Jan.");
    });

    it("menu formułek: najpierw pasujące do oceny, potem pozostałe, w ustalonej kolejności", () => {
        const t = (id: string, minRating: number, maxRating: number, order: number): ReviewReplyTemplateItem => ({ id, label: id, text: "Treść", minRating, maxRating, order });
        const { matching, other } = splitTemplatesForRating([t("b", 4, 5, 1), t("a", 4, 5, 0), t("low", 1, 3, 2)], 5);
        expect(matching.map((x) => x.id)).toEqual(["a", "b"]);
        expect(other.map((x) => x.id)).toEqual(["low"]);
    });

    it("walidacja formułki: nazwa, treść i zakres ocen", () => {
        expect(validateReplyTemplate({ label: "  Krótko  ", text: "Dziękujemy!", minRating: 4, maxRating: 5 })).toEqual({ value: { label: "Krótko", text: "Dziękujemy!", minRating: 4, maxRating: 5 } });
        expect(validateReplyTemplate({ label: "X", text: "Dziękujemy!", minRating: 4, maxRating: 5 })).toHaveProperty("error");
        expect(validateReplyTemplate({ label: "Krótko", text: "Hej", minRating: 4, maxRating: 5 })).toHaveProperty("error");
        expect(validateReplyTemplate({ label: "Krótko", text: "Dziękujemy!", minRating: 5, maxRating: 3 })).toHaveProperty("error");
        expect(validateReplyTemplate({ label: "Krótko", text: "Dziękujemy!", minRating: 0, maxRating: 6 })).toHaveProperty("error");
    });
});
