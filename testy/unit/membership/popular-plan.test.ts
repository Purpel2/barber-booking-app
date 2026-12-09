import { describe, it, expect } from "vitest";
import { pickPopularPlanId } from "@/lib/membership/popular-plan";

describe("Etykieta „Najczęściej wybierany”", () => {
    const counts = [
        { planId: "basic", count: 4 },
        { planId: "premium", count: 7 },
    ];

    it("pakiet z największą liczbą aktywnych subskrypcji, gdy osiąga próg", () => {
        expect(pickPopularPlanId(counts, 5)).toBe("premium");
        expect(pickPopularPlanId(counts, 7)).toBe("premium");
    });
    it("poniżej progu, przy wyłączonej etykiecie albo bez subskrypcji nie wyświetla się", () => {
        expect(pickPopularPlanId(counts, 8)).toBeNull();
        expect(pickPopularPlanId(counts, null)).toBeNull();
        expect(pickPopularPlanId([{ planId: "basic", count: 0 }], 1)).toBeNull();
        expect(pickPopularPlanId([], 1)).toBeNull();
    });
    it("remis na prowadzeniu: żaden pakiet", () => {
        expect(pickPopularPlanId([{ planId: "a", count: 3 }, { planId: "b", count: 3 }], 1)).toBeNull();
    });
});
