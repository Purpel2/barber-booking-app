import { describe, it, expect } from "vitest";
import {
    parseAmount,
    formatPLN,
    formatDate,
    formatTime,
    formatDateTime,
    formatRelative,
} from "@/lib/format";

describe("Formatowanie kwot i dat (lib/format)", () => {
    describe("parseAmount", () => {
        it("poprawnie parsuje liczby typu number", () => {
            expect(parseAmount(120)).toBe(120);
            expect(parseAmount(14.99)).toBe(14.99);
            expect(parseAmount(-25.5)).toBe(-25.5);
            expect(parseAmount(0)).toBe(0);
        });

        it("poprawnie parsuje ciągi tekstowe z kropką i przecinkiem", () => {
            expect(parseAmount("120.50")).toBe(120.5);
            expect(parseAmount("120,50")).toBe(120.5);
            expect(parseAmount(" 1 450,99 ")).toBe(1450.99);
        });

        it("obsługuje obiekty Decimal-like (Prisma)", () => {
            const decimalObj = { toNumber: () => 79.9 };
            expect(parseAmount(decimalObj)).toBe(79.9);

            const toStringObj = { toString: () => "89,50" };
            expect(parseAmount(toStringObj)).toBe(89.5);
        });

        it("bezpiecznie zwraca 0 dla wartości pustych i niepoprawnych", () => {
            expect(parseAmount(null)).toBe(0);
            expect(parseAmount(undefined)).toBe(0);
            expect(parseAmount("nie-liczba")).toBe(0);
            expect(parseAmount(NaN)).toBe(0);
        });
    });

    describe("formatPLN", () => {
        it("formatuje kwoty zgodnie z polskim standardem walutowym z twardą spacją (\\u00A0zł)", () => {
            const res = formatPLN(12.5);
            expect(res).toContain("12,50");
            expect(res.endsWith("\u00A0zł")).toBe(true);
        });

        it("obsługuje opcję hideCurrency", () => {
            const res = formatPLN(120, { hideCurrency: true });
            expect(res).toBe("120,00");
            expect(res).not.toContain("zł");
        });

        it("pozwala na konfigurację precyzji miejsc po przecinku", () => {
            const noFrac = formatPLN(150, { minimumFractionDigits: 0, maximumFractionDigits: 0 });
            expect(noFrac).toContain("150");
            expect(noFrac).not.toContain("150,00");
            expect(noFrac.endsWith("\u00A0zł")).toBe(true);
        });

        it("obsługuje znak wymuszony signDisplay", () => {
            const plus = formatPLN(45, { signDisplay: "always" });
            expect(plus.startsWith("+")).toBe(true);
        });

        it("bezpiecznie formatuje 0 dla wartości null lub undefined", () => {
            const res = formatPLN(null);
            expect(res).toContain("0,00");
            expect(res.endsWith("\u00A0zł")).toBe(true);
        });
    });

    describe("formatDate & formatTime & formatDateTime", () => {
        const testDate = new Date(2026, 9, 27, 14, 30);

        it("formatDate formatuje datę po polsku", () => {
            const def = formatDate(testDate);
            expect(def).toContain("27");
            expect(def).toContain("października");
            expect(def).toContain("2026");

            const custom = formatDate(testDate, "dd.MM.yyyy");
            expect(custom).toBe("27.10.2026");
        });

        it("formatTime formatuje godzinę w standardzie 24h", () => {
            expect(formatTime(testDate)).toBe("14:30");
        });

        it("formatDateTime formatuje pełną datę i godzinę", () => {
            const res = formatDateTime(testDate);
            expect(res).toBe("27.10.2026, 14:30");
        });

        it("bezpiecznie obsługuje puste i niepoprawne daty", () => {
            expect(formatDate(null)).toBe("-");
            expect(formatDate("invalid-date")).toBe("-");
            expect(formatTime(null)).toBe("--:--");
            expect(formatDateTime(undefined)).toBe("-");
        });
    });

    describe("formatRelative", () => {
        it("zwraca polski tekst czasu względnego", () => {
            const tenMinutesAgo = new Date(Date.now() - 1000 * 60 * 10);
            const res = formatRelative(tenMinutesAgo);
            expect(res).toContain("temu");
        });

        it("bezpiecznie obsługuje puste wartości", () => {
            expect(formatRelative(null)).toBe("-");
        });
    });
});

describe("pluralPl", () => {
    it("odmienia po liczebniku", async () => {
        const { pluralPl } = await import("@/lib/format");
        const f = (n: number) => pluralPl(n, "wizyta", "wizyty", "wizyt");
        expect([0, 1, 2, 4, 5, 12, 14, 21, 22, 25, 112].map(f)).toEqual(["wizyt", "wizyta", "wizyty", "wizyty", "wizyt", "wizyt", "wizyt", "wizyt", "wizyty", "wizyt", "wizyt"]);
    });
});
