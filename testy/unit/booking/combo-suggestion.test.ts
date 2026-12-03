import { describe, it, expect } from "vitest";
import { findComboSuggestion } from "@/lib/booking/combo-suggestion";

describe("Podpowiedź „taniej w pakiecie”", () => {
    const hair = { id: "h", name: "Strzyżenie", price: 90 };
    const beard = { id: "b", name: "Broda", price: 60 };
    const combo = { id: "c", name: "Strzyżenie + broda", price: 130, comboItemIds: ["h", "b"] };
    it("podpowiada pakiet, gdy wybrano wszystkie składniki i pakiet jest tańszy", () => {
        expect(findComboSuggestion([hair, beard], [combo])).toMatchObject({ combo: { id: "c" }, separateTotal: 150, comboPrice: 130, savings: 20 });
    });
    it("bez podpowiedzi: brak składnika, pakiet droższy, pakiet bez składu", () => {
        expect(findComboSuggestion([hair], [combo])).toBeNull();
        expect(findComboSuggestion([hair, beard], [{ ...combo, price: 200 }])).toBeNull();
        expect(findComboSuggestion([hair, beard], [{ ...combo, comboItemIds: [] }])).toBeNull();
    });
    it("uwzględnia ceny promocyjne składników", () => {
        expect(findComboSuggestion([{ ...hair, discountedPrice: 70 }, beard], [combo])).toBeNull();
    });
});
