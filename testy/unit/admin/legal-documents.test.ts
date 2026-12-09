import { describe, it, expect } from "vitest";
import { isLegalDocumentKind, legalDocumentHref, looksLikePdf } from "@/lib/legal-documents";

describe("dokumenty prawne w stopce", () => {
    it("wgrany plik ma pierwszeństwo, bez niego zostaje domyślny PDF", () => {
        expect(legalDocumentHref("terms", "https://x.supabase.co/storage/v1/object/public/documents/terms-1.pdf")).toContain("terms-1.pdf");
        expect(legalDocumentHref("terms", null)).toBe("/dokumenty/regulamin.pdf");
        expect(legalDocumentHref("privacy", "  ")).toBe("/dokumenty/polityka-prywatnosci.pdf");
    });

    it("rozpoznaje PDF po sygnaturze, nie po nazwie", () => {
        expect(looksLikePdf(new TextEncoder().encode("%PDF-1.7\n..."))).toBe(true);
        expect(looksLikePdf(new TextEncoder().encode("<html>nie pdf</html>"))).toBe(false);
        expect(looksLikePdf(new Uint8Array())).toBe(false);
    });

    it("przyjmuje tylko znane rodzaje dokumentów", () => {
        expect(isLegalDocumentKind("terms")).toBe(true);
        expect(isLegalDocumentKind("../etc")).toBe(false);
    });
});
