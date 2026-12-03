import { describe, it, expect } from "vitest";
import { OTHER_REASON, NO_REASON, reasonIncomplete, reasonText } from "@/lib/ui/reason";

describe("Wybór powodu: lista i „Inne” z własnym tekstem", () => {
    it("wybór z listy zwraca tekst; „Inne” wymaga min. 3 znaków i normalizuje spacje", () => {
        expect(reasonText({ choice: "Na prośbę klienta", custom: "" })).toBe("Na prośbę klienta");
        expect(reasonText({ choice: OTHER_REASON, custom: " a " })).toBeNull();
        expect(reasonText({ choice: OTHER_REASON, custom: "  klient   się spóźni " })).toBe("klient się spóźni");
        expect(reasonText({ choice: OTHER_REASON, custom: "x".repeat(300) })).toHaveLength(200);
    });
    it("pole opcjonalne: brak wyboru jest poprawny, puste „Inne” blokuje zapis", () => {
        expect(reasonText({ choice: NO_REASON, custom: "" })).toBeNull();
        expect(reasonIncomplete({ choice: NO_REASON, custom: "" })).toBe(false);
        expect(reasonIncomplete({ choice: OTHER_REASON, custom: "" })).toBe(true);
        expect(reasonIncomplete({ choice: OTHER_REASON, custom: "serwis fotela" })).toBe(false);
    });
});
