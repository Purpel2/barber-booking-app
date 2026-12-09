import { describe, it, expect } from "vitest";
import { pickVipCoverage, type VipLine } from "@/lib/membership/vip-benefit";
import { vipBalanceText, vipBookingNotes } from "@/lib/membership/vip-booking";

const cut: VipLine = { id: "cut", name: "Strzyżenie klasyczne", price: 90, isAddon: false, isVipRefresh: false };
const beard: VipLine = { id: "beard", name: "Broda", price: 60, isAddon: false, isVipRefresh: false };
const refresh: VipLine = { id: "ref", name: "Szybkie odświeżenie", price: 50, isAddon: false, isVipRefresh: true };
const wax: VipLine = { id: "wax", name: "Wosk", price: 20, isAddon: true, isVipRefresh: false };

describe("VIP w kreatorze rezerwacji", () => {
    it("przy dwóch usługach głównych mówi, którą pokrywa pakiet", () => {
        const notes = vipBookingNotes(pickVipCoverage([beard, cut], { fullServicesRemaining: 2, refreshServicesRemaining: 0 }), 2);
        expect(notes[0]).toBe("Zużyje 1 wizytę z pakietu.");
        expect(notes[1]).toContain("„Strzyżenie klasyczne”");
    });

    it("ostrzega, gdy odświeżenie zużyje pełną wizytę", () => {
        const notes = vipBookingNotes(pickVipCoverage([refresh, wax], { fullServicesRemaining: 1, refreshServicesRemaining: 0 }), 1);
        expect(notes[0]).toMatch(/odświeżenia .* się skończyły/i);
        expect(notes[1]).toBe("Dodatki są płatne według cennika.");
    });

    it("odświeżenie z puli odświeżeń", () => {
        expect(vipBookingNotes(pickVipCoverage([refresh], { fullServicesRemaining: 1, refreshServicesRemaining: 2 }), 1)[0]).toBe("Zużyje 1 odświeżenie z pakietu.");
    });

    it("usługi wykluczone i wyczerpana pula", () => {
        const excluded = pickVipCoverage([{ ...cut, vipExcluded: true }], { fullServicesRemaining: 1, refreshServicesRemaining: 0 });
        expect(vipBookingNotes(excluded, 1)).toEqual(["Wybrane usługi nie są objęte pakietem VIP."]);
        const empty = pickVipCoverage([cut], { fullServicesRemaining: 0, refreshServicesRemaining: 0 });
        expect(vipBookingNotes(empty, 1)).toEqual(["Pula pakietu na ten okres jest wykorzystana."]);
    });

    it("pasek salda: wyczerpana pula pokazuje datę odnowienia", () => {
        const text = vipBalanceText({ planName: "Gold", fullRemaining: 0, refreshRemaining: 0, refreshTotal: 2, until: "2026-12-31T12:00:00Z" });
        expect(text).toBe("Pula na ten okres wykorzystana. Nowa od 31 grudnia.");
        expect(vipBalanceText({ planName: "Gold", fullRemaining: 2, refreshRemaining: 1, refreshTotal: 2, until: "" })).toBe("Zostały Ci 2 wizyty i 1 odświeżenie.");
    });
});
