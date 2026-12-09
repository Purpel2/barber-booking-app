import { describe, it, expect } from "vitest";
import { canQuickFinish } from "@/app/staff/_lib/quick-finish";

describe("Szybkie zakończenie opłaconej wizyty", () => {
    it("wizyta opłacona online albo pokryta z pakietu VIP: jedno dotknięcie", () => {
        expect(canQuickFinish({ totalPrice: 90, paymentMethod: "ONLINE", paymentStatus: "PAID" })).toBe(true);
        expect(canQuickFinish({ totalPrice: 0, paymentMethod: "ON_SITE", paymentStatus: "PENDING" })).toBe(true);
    });
    it("płatność w salonie albo nieopłacona online: zwykłe rozliczenie", () => {
        expect(canQuickFinish({ totalPrice: 90, paymentMethod: "ON_SITE", paymentStatus: "PENDING" })).toBe(false);
        expect(canQuickFinish({ totalPrice: 90, paymentMethod: "ONLINE", paymentStatus: "PENDING" })).toBe(false);
    });
});
