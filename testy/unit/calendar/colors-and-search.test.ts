import { describe, it, expect } from "vitest";
import { isUnsettled, statusToneKey, STATUS_TONES, BARBER_TONES } from "@/app/admin/calendar/_components/appointment-tones";
import { clientSearchWhere, parseClientSearch } from "@/lib/calendar/client-search";

describe("Kalendarz: kolory, nierozliczone wizyty, wyszukiwarka", () => {
    it("potwierdzona = niebieski (info) na kaflu i w legendzie; czeka na płatność online = warning", () => {
        const key = statusToneKey({ status: "CONFIRMED", paymentStatus: "PENDING", paymentMethod: "ON_SITE" });
        expect(key).toBe("CONFIRMED");
        expect(STATUS_TONES.CONFIRMED.tile).toContain("bg-info-bg");
        expect(STATUS_TONES.CONFIRMED.dot).toBe("bg-info");
        expect(statusToneKey({ status: "CONFIRMED", paymentStatus: "PENDING", paymentMethod: "ONLINE" })).toBe("PENDING_ONLINE");
        expect(statusToneKey({ status: "IN_PROGRESS", paymentStatus: "PAID", paymentMethod: "ON_SITE" })).toBe("CONFIRMED");
        for (const t of BARBER_TONES) expect(t.tile).toContain(t.dot.replace("bg-", ""));
    });
    it("nierozliczona: koniec minął, status potwierdzona / w trakcie", () => {
        const end = "2026-11-27T10:00:00.000Z";
        const after = Date.parse(end) + 60_000;
        expect(isUnsettled({ status: "CONFIRMED", endTime: end }, after)).toBe(true);
        expect(isUnsettled({ status: "IN_PROGRESS", endTime: end }, after)).toBe(true);
        expect(isUnsettled({ status: "COMPLETED", endTime: end }, after)).toBe(false);
        expect(isUnsettled({ status: "CONFIRMED", endTime: end }, Date.parse(end) - 60_000)).toBe(false);
    });
    it("szukajka rozpoznaje telefon, e-mail i imię z nazwiskiem", () => {
        expect(parseClientSearch("ab")).toBeNull();
        expect(parseClientSearch("+48 600 100 200")).toEqual({ kind: "phone", digits: "600100200" });
        expect(parseClientSearch("600-1")).toEqual({ kind: "phone", digits: "6001" });
        expect(parseClientSearch("Jan.Kowalski@Mail.pl")).toEqual({ kind: "email", value: "jan.kowalski@mail.pl" });
        expect(parseClientSearch("  Jan   Kow ")).toEqual({ kind: "name", tokens: ["Jan", "Kow"] });
        expect(clientSearchWhere({ kind: "name", tokens: ["Jan", "Kow"] })).toEqual({
            isArchived: false,
            AND: [{ fullName: { contains: "Jan", mode: "insensitive" } }, { fullName: { contains: "Kow", mode: "insensitive" } }],
        });
        expect(clientSearchWhere({ kind: "phone", digits: "600" })).toEqual({ isArchived: false, phoneBody: { contains: "600" } });
    });
});
