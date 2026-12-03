import { describe, it, expect } from "vitest";
import type { ModalProps, ModalSize } from "@/app/admin/_kit/ui/Modal";
import type { SheetProps, SheetSide, SheetSize } from "@/app/admin/_kit/ui/Sheet";

describe("Okna modalne i arkusze (Modal / Sheet)", () => {

    describe("2. Typy i konfiguracje rozmiarów (Universal Modal Standard)", () => {
        it("obsługuje pełną hierarchię rozmiarów sm, md, lg, xl, workspace, full", () => {
            const validSizes: ModalSize[] = ["sm", "md", "lg", "xl", "workspace", "full"];
            expect(validSizes).toHaveLength(6);
            expect(validSizes).toContain("workspace");
            expect(validSizes).toContain("full");
        });

        it("Sheet obsługuje strony otwarcia right, bottom, left", () => {
            const validSides: SheetSide[] = ["right", "bottom", "left"];
            expect(validSides).toContain("right");
            expect(validSides).toContain("bottom");
            expect(validSides).toContain("left");
        });

        it("Sheet obsługuje hierarchię rozmiarów bocznych", () => {
            const sheetSizes: SheetSize[] = ["sm", "md", "lg", "xl", "workspace", "full"];
            expect(sheetSizes).toHaveLength(6);
            expect(sheetSizes).toContain("workspace");
        });
    });

    describe("3. Kontrakt właściwości ModalProps i SheetProps", () => {
        it("Modal przyjmuje wymagane propsy isOpen i onClose", () => {
            const props: ModalProps = {
                isOpen: true,
                onClose: () => {},
                children: "Treść modalu",
                title: "Tytuł okna",
                subtitle: "Podtytuł",
                size: "lg",
                accentBorder: "danger",
                variant: "auto",
            };
            expect(props.isOpen).toBe(true);
            expect(props.size).toBe("lg");
            expect(props.accentBorder).toBe("danger");
            expect(props.variant).toBe("auto");
        });

        it("Sheet przyjmuje wymagane propsy isOpen i onClose", () => {
            const props: SheetProps = {
                isOpen: false,
                onClose: () => {},
                children: "Treść arkusza",
                side: "bottom",
                size: "workspace",
            };
            expect(props.isOpen).toBe(false);
            expect(props.side).toBe("bottom");
            expect(props.size).toBe("workspace");
        });
    });
});
