import { describe, it, expect } from "vitest";
import { filterPaletteCommands, parseCalendarQuickAction } from "@/lib/admin/command-palette";
import { ADMIN_NAV_ITEMS } from "@/lib/admin/nav";

describe("Nawigacja i paleta poleceń (Ctrl+K)", () => {
    it("Portfolio jest w grupie ZESPÓŁ", () => {
        expect(ADMIN_NAV_ITEMS.find((i) => i.id === "nav-portfolio")?.group).toBe("ZESPÓŁ");
    });
    const cmds = [
        { kind: "nav" as const, title: "Kalendarz", keywords: ["kalendarz"] },
        { kind: "nav" as const, title: "Zespół", subtitle: "Grafik i role" },
        { kind: "action" as const, title: "Walk-in", keywords: ["z ulicy"] },
        { kind: "action" as const, title: "Zmiana grafiku", keywords: ["grafik"] },
    ];
    it("domyślnie wyłącznie nawigacja; akcje dopiero w zakresie „Wszystko z akcjami”", () => {
        expect(filterPaletteCommands(cmds, "", "nav").map((c) => c.title)).toEqual(["Kalendarz", "Zespół"]);
        expect(filterPaletteCommands(cmds, "", "all")).toHaveLength(4);
        expect(filterPaletteCommands(cmds, "walk", "nav")).toHaveLength(0);
        expect(filterPaletteCommands(cmds, "walk", "all").map((c) => c.title)).toEqual(["Walk-in"]);
    });
    it("bez prefiksów: zwykłe wyszukiwanie, bez polskich znaków", () => {
        expect(filterPaletteCommands(cmds, "zespol", "nav").map((c) => c.title)).toEqual(["Zespół"]);
        expect(filterPaletteCommands(cmds, "grafik", "all").map((c) => c.title)).toEqual(["Zespół", "Zmiana grafiku"]);
        expect(filterPaletteCommands(cmds, ">walk", "all")).toHaveLength(0);
    });
    it("akcja kalendarza z adresu: tylko znane wartości", () => {
        expect(parseCalendarQuickAction("walkin")).toBe("walkin");
        expect(parseCalendarQuickAction("delete-all")).toBeNull();
        expect(parseCalendarQuickAction(undefined)).toBeNull();
    });
});
