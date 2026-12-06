import { describe, it, expect } from "vitest";
import { computeEffectivePermissions, detectSelfDemotion } from "@/lib/auth/effective-permissions";

describe("Uprawnienia efektywne i blokada samo-degradacji", () => {
    it("ADMIN ma komplet 12 uprawnień; STAFF = rola ∪ indywidualne", () => {
        expect(computeEffectivePermissions({ role: "ADMIN", rolePermissions: [], customPermissions: [] })).toHaveLength(12);
        expect(
            computeEffectivePermissions({ role: "STAFF", rolePermissions: ["VIEW_SALON_CALENDAR"], customPermissions: ["EXPORT_DATA"] })
        ).toEqual(["VIEW_SALON_CALENDAR", "EXPORT_DATA"]);
        expect(computeEffectivePermissions({ role: "USER", rolePermissions: ["VIEW_FINANCES"], customPermissions: [] })).toEqual([]);
    });

    it("wykrywa utratę VIEW_FINANCES / MANAGE_STAFF", () => {
        expect(detectSelfDemotion(["VIEW_FINANCES", "MANAGE_STAFF", "EXPORT_DATA"], ["MANAGE_STAFF"])).toEqual(["VIEW_FINANCES"]);
        expect(detectSelfDemotion(["EXPORT_DATA"], [])).toEqual([]);
    });
});
