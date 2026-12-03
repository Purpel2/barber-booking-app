import { describe, it, expect } from "vitest";
import { getInitials, getAvatarHue, getAvatarColors, normalizeAvatarSeed } from "@/lib/ui/Avatar";
import {
    uploadAvatarImage,
    deleteAvatarImage,
    MAX_AVATAR_SIZE_BYTES,
} from "@/lib/storage/avatar-images";

describe("Awatar: inicjały, kolory i wgrywanie zdjęcia", () => {
    describe("1. Obliczanie inicjałów (getInitials) — wyłącznie pierwsza litera imienia", () => {
        it("zwraca jedną wielką literę imienia dla imienia i nazwiska", () => {
            expect(getInitials("Jan Kowalski")).toBe("J");
            expect(getInitials("Adam Nowak")).toBe("A");
        });

        it("bezpiecznie obsługuje polskie znaki diakrytyczne (UTF-8)", () => {
            expect(getInitials("Łukasz Kowalski")).toBe("Ł");
            expect(getInitials("Świętosław Żurawski")).toBe("Ś");
            expect(getInitials("żaneta")).toBe("Ż");
        });

        it("dla wieloczłonowych imion i nazwisk zwraca wyłącznie literę pierwszego słowa", () => {
            expect(getInitials("Anna Maria Wesołowska")).toBe("A");
            expect(getInitials("Jan Krzysztof Bielecki")).toBe("J");
        });

        it("pomija wiodące znaki niebędące literami", () => {
            expect(getInitials("(Marek) Walk-in")).toBe("M");
            expect(getInitials("@admin")).toBe("A");
        });

        it("odporny na białe znaki, spacje wiodące i końcowe", () => {
            expect(getInitials("   Piotr    Zieliński   ")).toBe("P");
            expect(getInitials(" \t \n ")).toBe("");
        });

        it("zwraca pusty ciąg dla pustych wartości lub braku danych bez rzucania wyjątku", () => {
            expect(getInitials("")).toBe("");
            expect(getInitials(null)).toBe("");
            expect(getInitials(undefined)).toBe("");
        });

        it("zawsze zwraca dokładnie jeden znak dla niepustej nazwy", () => {
            for (const n of ["Jan Kowalski", "Łukasz", "Anna Maria Wesołowska", "x y z"]) {
                expect(Array.from(getInitials(n))).toHaveLength(1);
            }
        });
    });

    describe("2. Kolor inicjałów: odcień OKLCH z hasha ziarna (getAvatarHue / getAvatarColors)", () => {
        it("deterministyczny dla tego samego ziarna", () => {
            expect(getAvatarHue("user_123")).toBe(getAvatarHue("user_123"));
            expect(getAvatarColors("user_123")).toEqual(getAvatarColors("user_123"));
        });

        it("niewrażliwy na wielkość liter i spacje", () => {
            expect(getAvatarHue("ŁUKASZ  NOWAK")).toBe(getAvatarHue("  łukasz nowak  "));
        });

        it("pełna nazwa rozróżnia osoby o tym samym imieniu", () => {
            expect(getAvatarHue("Jan Kowalski")).not.toBe(getAvatarHue("Jan Nowak"));
        });

        it("nigdy nie zwraca czerwieni (odcień w zakresie 45°–345°)", () => {
            for (let i = 0; i < 2000; i++) {
                const h = getAvatarHue(`seed-${i}`)!;
                expect(h).toBeGreaterThanOrEqual(45);
                expect(h).toBeLessThan(345);
            }
        });

        it("rozkład odcieni jest zrównoważony (każdy z 10 przedziałów dostaje 5–15% ziaren)", () => {
            const buckets = new Array(10).fill(0);
            const n = 3000;
            for (let i = 0; i < n; i++) {
                const h = getAvatarHue(`cuid${i}x${i * 7}`)!;
                buckets[Math.min(9, Math.floor((h - 45) / 30))]++;
            }
            for (const b of buckets) {
                expect(b / n).toBeGreaterThan(0.05);
                expect(b / n).toBeLessThan(0.15);
            }
        });

        it("stała jasność i nasycenie — różni się tylko odcień", () => {
            const c = getAvatarColors("abc")!;
            expect(c.background).toMatch(/^oklch\(0\.32 0\.06 [\d.]+\)$/);
            expect(c.color).toMatch(/^oklch\(0\.87 0\.09 [\d.]+\)$/);
        });

        it("brak ziarna → null (neutralny wariant)", () => {
            expect(getAvatarColors("")).toBeNull();
            expect(getAvatarColors(null)).toBeNull();
            expect(normalizeAvatarSeed("  A  B ")).toBe("a b");
        });
    });

    describe("4. Bezpieczny Upload do Storage (uploadAvatarImage)", () => {
        it("odrzuca pliki o niedozwolonym typie MIME (np. PDF, SVG)", async () => {
            const res = await uploadAvatarImage({
                fileBuffer: Buffer.from("pdf-data"),
                originalFileName: "document.pdf",
                contentType: "application/pdf",
                userId: "user-test-1",
            });
            expect(res.success).toBe(false);
            expect(res.error).toContain("Niedozwolony format");
        });

        it("odrzuca pliki przekraczające limit 5 MB", async () => {
            const bigBuffer = Buffer.alloc(MAX_AVATAR_SIZE_BYTES + 1024);
            const res = await uploadAvatarImage({
                fileBuffer: bigBuffer,
                originalFileName: "huge-photo.jpg",
                contentType: "image/jpeg",
                userId: "user-test-1",
            });
            expect(res.success).toBe(false);
            expect(res.error).toContain("przekracza dopuszczalny limit 5 MB");
        });

        it("poprawnie zapisuje poprawny plik graficzny i zwraca URL", async () => {
            const validBuffer = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.from("image-data")]);
            const res = await uploadAvatarImage({
                fileBuffer: validBuffer,
                originalFileName: "my-photo.webp",
                contentType: "image/webp",
                userId: "user-test-123",
            });
            expect(res.success).toBe(true);
            expect(typeof res.url).toBe("string");
            expect(await deleteAvatarImage(res.url!)).toBe(true);
        });

        it("odrzuca plik, który deklaruje image/webp, ale nie jest obrazem", async () => {
            const res = await uploadAvatarImage({
                fileBuffer: Buffer.from("fake-webp-image-data"),
                originalFileName: "my-photo.webp",
                contentType: "image/webp",
                userId: "user-test-123",
            });
            expect(res.success).toBe(false);
            expect(res.error).toMatch(/nie jest obrazem/);
        });

        it("bezpiecznie obsługuje usuwanie awatara", async () => {
            const deleteRes = await deleteAvatarImage("");
            expect(deleteRes).toBe(true);
        });
    });
});
