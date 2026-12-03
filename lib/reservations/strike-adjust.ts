export type StrikeOp = "ADD" | "REMOVE" | "CLEAR";

/** Wynik zmiany liczby ostrzeżeń: nowy licznik i czy konto zostanie zablokowane lub odblokowane. */
export function planStrikeAdjustment(input: { op: StrikeOp; count: number; isBlocked: boolean; maxStrikes: number; autoUnblock: boolean }): {
    count: number;
    isBlocked: boolean;
    willUnblock: boolean;
    willBlock: boolean;
} {
    const count = input.op === "ADD" ? input.count + 1 : input.op === "REMOVE" ? Math.max(0, input.count - 1) : 0;
    const willBlock = input.op === "ADD" && !input.isBlocked && count >= input.maxStrikes;
    const willUnblock = input.op !== "ADD" && input.isBlocked && input.autoUnblock && count < input.maxStrikes;
    return { count, isBlocked: willBlock ? true : willUnblock ? false : input.isBlocked, willBlock, willUnblock };
}
