import { describe, it, expect } from "vitest";
import { resolveServiceImages } from "@/lib/ui/ServiceThumbnail";

describe("Dobór zdjęć usług (resolveServiceImages)", () => {
    it("wizyta z kilkoma usługami → ich własne zdjęcia (max 3)", () => {
        const r = resolveServiceImages([
            { service: { name: "A", imageUrl: "/a.webp" } },
            { service: { name: "B", imageUrl: null } },
            { service: { name: "C", imageUrl: "/c.webp" } },
        ]);
        expect(r).toEqual(["/a.webp", "/c.webp"]);
    });

    it("pakiet „A + B” bierze zdjęcia z katalogu po nazwie (odporne na zmianę mapy)", () => {
        const catalog = [
            { name: "Fade", imageUrl: "/fade.webp" },
            { name: "Broda", imageUrl: "/broda.webp" },
        ];
        expect(resolveServiceImages([{ name: "Fade + Broda", imageUrl: "/combo.webp" }], catalog)).toEqual(["/fade.webp", "/broda.webp"]);
    });

    it("pakiet bez katalogu → mapa statyczna, potem słowa kluczowe", () => {
        expect(resolveServiceImages([{ name: "Golenie Głowy + Broda" }])).toEqual([
            "/images/services/head-shave.webp",
            "/images/services/beard-trim.webp",
        ]);
        expect(resolveServiceImages([{ name: "Strzyżenie włosów + Broda XL" }])).toEqual([
            "/images/services/mens-cut.webp",
            "/images/services/beard-trim.webp",
        ]);
    });

    it("pojedyncza usługa → własne zdjęcie, brak → pusta lista", () => {
        expect(resolveServiceImages([{ name: "Fade", imageUrl: "/fade.webp" }])).toEqual(["/fade.webp"]);
        expect(resolveServiceImages([{ name: "Fade", imageUrl: null }])).toEqual([]);
        expect(resolveServiceImages([])).toEqual([]);
    });
});
