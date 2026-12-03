import { describe, it, expect } from "vitest";
import { auditActionLabel, auditEntityHref } from "@/lib/admin/audit-labels";

describe("Dziennik zdarzeń: etykiety i linki", () => {
    it("opisy po polsku i linki", () => {
        expect(auditActionLabel("APPOINTMENT_STATUS_COMPLETED")).toBe("Zakończono wizytę");
        expect(auditActionLabel("SOMETHING_NEW")).toBe("Something new");
        expect(auditEntityHref("User", "u1")).toBe("/admin/users/u1");
        expect(auditEntityHref("Transaction", "TRX-1")).toContain("search=TRX-1");
        expect(auditEntityHref("Export", "x")).toBeNull();
    });
});
