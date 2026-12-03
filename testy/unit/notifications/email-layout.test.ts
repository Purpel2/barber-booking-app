import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { transactionalEmailHtml } from "@/lib/notifications/email-layout";

afterEach(() => vi.restoreAllMocks());

describe("Szablon e-maila transakcyjnego", () => {
    it("escapuje dane wejściowe i bierze adres salonu z ustawień", () => {
        const html = transactionalEmailHtml({
            heading: "Wizyta <b>",
            intro: "Cześć <script>alert(1)</script>",
            rows: [["Barber", "Jan & Syn"]],
            salon: { name: "Fresh Cut", addressStreet: "al. Grunwaldzka 238A", addressPostalCode: "80-266", addressCity: "Gdańsk", phone: "+48 58 555 23 80", email: "k@f.pl", mapUrl: null, openingHours: [] },
        });
        expect(html).not.toContain("<script>");
        expect(html).toContain("&lt;script&gt;");
        expect(html).toContain("Jan &amp; Syn");
        expect(html).toContain("al. Grunwaldzka 238A, 80-266 Gdańsk");
    });
});
