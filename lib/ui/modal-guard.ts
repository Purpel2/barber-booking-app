export type ModalCloseSource = "backdrop" | "escape" | "close-button";
export type ModalCloseDecision = "close" | "confirm" | "ignore";

/** Decyzja przy próbie zamknięcia okna: zamknij, zignoruj albo zapytaj o porzucenie niezapisanych zmian. */
export function modalCloseDecision(input: { source: ModalCloseSource; dirty: boolean; closeOnClickOutside: boolean; closeOnEsc: boolean }): ModalCloseDecision {
    if (input.source === "backdrop" && !input.closeOnClickOutside) return "ignore";
    if (input.source === "escape" && !input.closeOnEsc) return "ignore";
    if (!input.dirty) return "close";
    return input.source === "backdrop" ? "ignore" : "confirm";
}
