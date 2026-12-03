import { describe, it, expect } from "vitest";
import { CUT_FORMULA_PRESETS, hasCutFormulaToken, toggleCutFormulaToken } from "@/lib/clients/cut-profile";

describe("Chipy formuły strzyżenia", () => {
    it("wielokrotny wybór dodaje i usuwa znacznik, zachowując własny tekst", () => {
        let v = toggleCutFormulaToken("kark ręcznie", "1.5 mm");
        expect(v).toBe("kark ręcznie, 1.5 mm");
        v = toggleCutFormulaToken(v, "Nożyczki");
        expect(hasCutFormulaToken(v, "nożyczki")).toBe(true);
        v = toggleCutFormulaToken(v, "1.5 MM");
        expect(v).toBe("kark ręcznie, Nożyczki");
    });

    it("fade: jeden wybór zastępuje wartość, ponowne tapnięcie czyści", () => {
        expect(CUT_FORMULA_PRESETS.fade.single).toBe(true);
        expect(toggleCutFormulaToken("Low fade", "Mid fade", true)).toBe("Mid fade");
        expect(toggleCutFormulaToken("Mid fade", "Mid fade", true)).toBe("");
    });

    it("presety obejmują wymagane osłonki i fade", () => {
        expect(CUT_FORMULA_PRESETS.sides.options).toEqual(expect.arrayContaining(["0.5 mm", "1.5 mm", "3 mm", "4.5 mm", "6 mm", "Nożyczki"]));
        expect(CUT_FORMULA_PRESETS.fade.options).toEqual(expect.arrayContaining(["Low fade", "Mid fade", "High fade", "Taper"]));
    });
});
