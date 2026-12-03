import { describe, it, expect } from "vitest";
import { resolveChairShortcut, type ShortcutEventLike } from "@/app/staff/_lib/shortcuts";

const key = (k: string, over: Partial<ShortcutEventLike> = {}): ShortcutEventLike => ({
    key: k,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    target: { tagName: "BODY" } as unknown as EventTarget,
    ...over,
});
const desk = { finePointer: true, dialogOpen: false };

describe("Skróty klawiszowe stanowiska", () => {
    it("mapuje J/K/S/R/B/L/Esc (bez względu na wielkość liter)", () => {
        expect(resolveChairShortcut(key("j"), desk)).toBe("next");
        expect(resolveChairShortcut(key("K"), desk)).toBe("prev");
        expect(resolveChairShortcut(key("s"), desk)).toBe("start");
        expect(resolveChairShortcut(key("r"), desk)).toBe("checkout");
        expect(resolveChairShortcut(key("b"), desk)).toBe("break");
        expect(resolveChairShortcut(key("l"), desk)).toBe("late");
        expect(resolveChairShortcut(key("Escape"), desk)).toBe("cancel");
        expect(resolveChairShortcut(key("x"), desk)).toBeNull();
    });

    it("ignoruje Ctrl / ⌘ / Alt (Ctrl+R, ⌘K należą do przeglądarki i palety)", () => {
        expect(resolveChairShortcut(key("r", { ctrlKey: true }), desk)).toBeNull();
        expect(resolveChairShortcut(key("k", { metaKey: true }), desk)).toBeNull();
        expect(resolveChairShortcut(key("s", { altKey: true }), desk)).toBeNull();
    });

    it("ignoruje pisanie w polach; Esc w polu nadal anuluje rozliczenie", () => {
        for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
            expect(resolveChairShortcut(key("s", { target: { tagName } as unknown as EventTarget }), desk)).toBeNull();
        }
        expect(resolveChairShortcut(key("j", { target: { tagName: "DIV", isContentEditable: true } as unknown as EventTarget }), desk)).toBeNull();
        expect(resolveChairShortcut(key("Escape", { target: { tagName: "INPUT" } as unknown as EventTarget }), desk)).toBe("cancel");
    });

    it("wyłączone przy otwartym oknie, na ekranie dotykowym, przy IME i autopowtarzaniu", () => {
        expect(resolveChairShortcut(key("s"), { finePointer: true, dialogOpen: true })).toBeNull();
        expect(resolveChairShortcut(key("s"), { finePointer: false, dialogOpen: false })).toBeNull();
        expect(resolveChairShortcut(key("s", { isComposing: true }), desk)).toBeNull();
        expect(resolveChairShortcut(key("j", { repeat: true }), desk)).toBeNull();
    });
});
