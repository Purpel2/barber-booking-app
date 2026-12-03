import { describe, it, expect } from "vitest";
import { BARBER_SLUG_RE, firstFreeSlug, slugifyBarberName } from "@/lib/barbers/slug";

describe("Slug barbera w publicznych linkach", () => {
    it("polskie znaki, spacje i symbole → czytelny slug", () => {
        expect(slugifyBarberName("Adam")).toBe("adam");
        expect(slugifyBarberName("Łukasz Żółć")).toBe("lukasz-zolc");
        expect(slugifyBarberName("  Mateusz  „Mat” Nowak!! ")).toBe("mateusz-mat-nowak");
        expect(slugifyBarberName("José")).toBe("jose");
        expect(slugifyBarberName("***")).toBe("barber");
    });
    it("wynik zawsze spełnia regułę adresu", () => {
        for (const n of ["Ądam Ęę", "A--B", "x".repeat(200)]) expect(BARBER_SLUG_RE.test(slugifyBarberName(n))).toBe(true);
    });
    it("kolizja → kolejny wolny wariant", async () => {
        const taken = new Set(["adam", "adam-2"]);
        expect(await firstFreeSlug("adam", async (s) => taken.has(s))).toBe("adam-3");
        expect(await firstFreeSlug("mateusz", async (s) => taken.has(s))).toBe("mateusz");
    });
    it("linki publiczne używają sluga, nie id", async () => {
        const { readFileSync } = await import("node:fs");
        const { fileURLToPath } = await import("node:url");
        const root = fileURLToPath(new URL("../../../", import.meta.url));
        expect(readFileSync(`${root}app/components/BarberScrollCards.tsx`, "utf8")).toContain("/portfolio?barber=${encodeURIComponent(barber.slug)}");
        expect(readFileSync(`${root}app/(site)/barbers/BarberItem.tsx`, "utf8")).toContain("/reservations?barber=${encodeURIComponent(barber.slug)}");
        expect(readFileSync(`${root}prisma/migrations/0_baseline/migration.sql`, "utf8")).toMatch(/CREATE UNIQUE INDEX "Barber_slug_key"/);
    });
});
