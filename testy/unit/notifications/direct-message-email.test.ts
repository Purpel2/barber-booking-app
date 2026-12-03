import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { directMessageEmailHtml } from "@/lib/notifications/email-layout";

const salon = {
    name: "Fresh Cut",
    addressStreet: "Prosta 1",
    addressPostalCode: "00-001",
    addressCity: "Warszawa",
    phone: "+48 600 100 200",
    email: "salon@freshcut.example",
    mapUrl: null,
    openingHours: [],
};

describe("E-mail z wiadomością od salonu", () => {
    it("ma stopkę z adresem salonu do odpowiedzi i escapuje treść", () => {
        const html = directMessageEmailHtml({ heading: "Zmiana godziny", body: "<b>Hej</b>\nDo zobaczenia", salon, quote: "Pytanie <x>" });
        expect(html).toContain("Odpowiedz na tę wiadomość");
        expect(html).toContain("salon@freshcut.example");
        expect(html).toContain("&lt;b&gt;Hej&lt;/b&gt;<br>Do zobaczenia");
        expect(html).toContain("Pytanie &lt;x&gt;");
        expect(html).not.toContain("<b>Hej</b>");
    });
    it("bez profilu salonu nadal informuje o odpowiedzi e-mailem", () => {
        expect(directMessageEmailHtml({ heading: "X", body: "Y", salon: null })).toContain("Odpowiedz na tę wiadomość");
    });
});
