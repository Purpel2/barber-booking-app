import { describe, it, expect } from "vitest";
import { chairAccessFor, checkoutAccessFor, noShowAccessFor, validateChairCheckoutScope } from "@/lib/staff/chair-policy";
import { normalizeCutFormula, isCutFormulaEmpty } from "@/lib/clients/cut-profile";

const staff = (barberId: string | null, permissions: string[]) =>
    ({ role: "STAFF", customPermissions: [], staffRole: { permissions }, barber: barberId ? { id: barberId } : null }) as never;
const admin = { role: "ADMIN", customPermissions: [], staffRole: null, barber: null } as never;

describe("Zasady stanowiska: własność wizyty i zakres kasy", () => {
    it("checkout: barber tylko własne wizyty, mimo MANAGE_APPOINTMENTS", () => {
        expect(checkoutAccessFor(staff("b1", ["MANAGE_APPOINTMENTS"]), "b1")).toEqual({ allowed: true, scope: "OWN_CHAIR" });
        expect(checkoutAccessFor(staff("b1", ["MANAGE_APPOINTMENTS"]), "b2").allowed).toBe(false);
    });
    it("checkout: recepcja (bez profilu barbera) i administrator — dowolne wizyty", () => {
        expect(checkoutAccessFor(staff(null, ["MANAGE_APPOINTMENTS"]), "b2")).toEqual({ allowed: true, scope: "RECEPTION" });
        expect(checkoutAccessFor(admin, "b2")).toEqual({ allowed: true, scope: "ADMIN" });
    });
    it("checkout: bez MANAGE_APPOINTMENTS nikt poza administratorem", () => {
        expect(checkoutAccessFor(staff("b1", []), "b1").allowed).toBe(false);
    });
    it("no-show: własna wizyta albo MANAGE_NO_SHOW", () => {
        expect(noShowAccessFor(staff("b1", []), "b1").allowed).toBe(true);
        expect(noShowAccessFor(staff("b1", []), "b2").allowed).toBe(false);
        expect(noShowAccessFor(staff("b1", ["MANAGE_NO_SHOW"]), "b2")).toEqual({ allowed: true, scope: "RECEPTION" });
    });
    it("podgląd wizyty: cudza wizyta barbera jest niedostępna", () => {
        expect(chairAccessFor(staff("b1", ["MANAGE_APPOINTMENTS"]), "b2")).toEqual({ allowed: false, error: "To nie jest Twoja wizyta." });
    });
    it("zakres kasy przy fotelu: usługi + napiwek; recepcja bez ograniczeń", () => {
        const base = { discountType: "NONE" as const, discountValue: 0 };
        expect(validateChairCheckoutScope("OWN_CHAIR", base)).toBeNull();
        expect(validateChairCheckoutScope("OWN_CHAIR", { ...base, discountType: "FIXED", discountValue: 5 })).toContain("recepcja");
        expect(validateChairCheckoutScope("RECEPTION", { ...base, discountType: "FIXED", discountValue: 5 })).toBeNull();
    });
});

describe("Formuła strzyżenia — walidacja", () => {
    it("przycina, zwija spacje w polach jednoliniowych, pusty tekst → null", () => {
        const res = normalizeCutFormula({ sides: "  boki   1.5 ", fade: "", notes: "  linia 1\n  linia 2 " });
        expect(res).toEqual({ value: { sides: "boki 1.5", fade: null, top: null, beard: null, product: null, notes: "linia 1\n  linia 2" } });
    });
    it("limit długości pola", () => {
        expect(normalizeCutFormula({ top: "x".repeat(121) })).toEqual({ error: "Pole „Góra” może mieć najwyżej 120 znaków." });
    });
    it("pusta formuła", () => {
        expect(isCutFormulaEmpty({ sides: null, notes: "" })).toBe(true);
        expect(isCutFormulaEmpty({ fade: "taper" })).toBe(false);
    });
});
