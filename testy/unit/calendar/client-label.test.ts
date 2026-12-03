import { describe, it, expect } from "vitest";
import { shortClientName } from "@/app/admin/calendar/_components/AppointmentCard";

describe("Krótka etykieta klienta w siatce", () => {
    it("„Jan Kowalski” → „Jan K.”", () => {
        expect(shortClientName("Jan Kowalski")).toBe("Jan K.");
        expect(shortClientName("Jan Maria Rokita")).toBe("Jan R.");
        expect(shortClientName("Gość")).toBe("Gość");
    });
});
