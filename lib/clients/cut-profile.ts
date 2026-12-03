export const CUT_FORMULA_FIELDS = ["sides", "fade", "top", "beard", "product", "notes"] as const;
export type CutFormulaField = (typeof CUT_FORMULA_FIELDS)[number];

export type CutFormula = { [K in CutFormulaField]?: string | null };

export const CUT_FORMULA_LABELS: Record<CutFormulaField, string> = {
    sides: "Boki i kark",
    fade: "Przejście (fade)",
    top: "Góra",
    beard: "Broda",
    product: "Produkt",
    notes: "Notatki",
};

export const CUT_FORMULA_MAX_LENGTH: Record<CutFormulaField, number> = {
    sides: 120,
    fade: 120,
    top: 120,
    beard: 120,
    product: 120,
    notes: 1000,
};

export interface ClientCutProfileView extends Required<{ [K in CutFormulaField]: string | null }> {
    updatedAt: string | null;
    updatedByName: string | null;
}

/** Normalizacja: przycięcie, zwinięcie białych znaków w polach jednoliniowych, pusty tekst → null. */
export function normalizeCutFormula(input: CutFormula): { value: Record<CutFormulaField, string | null> } | { error: string } {
    const value = {} as Record<CutFormulaField, string | null>;
    for (const field of CUT_FORMULA_FIELDS) {
        const raw = input[field];
        if (raw != null && typeof raw !== "string") return { error: `Nieprawidłowa wartość pola „${CUT_FORMULA_LABELS[field]}”.` };
        let v = (raw ?? "").trim();
        if (field !== "notes") v = v.replace(/\s+/g, " ");
        if (v.length > CUT_FORMULA_MAX_LENGTH[field]) {
            return { error: `Pole „${CUT_FORMULA_LABELS[field]}” może mieć najwyżej ${CUT_FORMULA_MAX_LENGTH[field]} znaków.` };
        }
        value[field] = v.length > 0 ? v : null;
    }
    return { value };
}

/** Czy formuła ma jakąkolwiek treść (pusty profil nie jest pokazywany przy fotelu). */
export function isCutFormulaEmpty(f: Partial<Record<CutFormulaField, string | null>>): boolean {
    return CUT_FORMULA_FIELDS.every((k) => !f[k]);
}

export const CUT_FORMULA_PRESETS: Record<Exclude<CutFormulaField, "notes">, { single: boolean; options: string[] }> = {
    sides: { single: false, options: ["0.5 mm", "1.5 mm", "3 mm", "4.5 mm", "6 mm", "Nożyczki", "Kark 0.5 mm", "Kark na zero"] },
    fade: { single: true, options: ["Low fade", "Mid fade", "High fade", "Skin fade", "Taper", "Klasycznie (bez fade)"] },
    top: { single: false, options: ["3–4 cm", "5–6 cm", "Długie", "Nożyczki", "Teksturowanie", "Na bok", "Do tyłu", "Grzywka"] },
    beard: { single: false, options: ["Trymer 3 mm", "Trymer 6 mm", "Trymer 9 mm", "Kontur nisko", "Kontur wysoko", "Ostra linia", "Naturalna linia", "Golenie brzytwą"] },
    product: { single: false, options: ["Glinka matowa", "Pasta matowa", "Puder", "Pomada", "Olejek do brody", "Bez produktu"] },
};

const TOKEN_SEPARATOR = ", ";

/** Znaczniki pola (porównanie bez wielkości liter). */
export function cutFormulaTokens(value: string | null | undefined): string[] {
    return (value ?? "")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
}

/** Czy wartość pola zawiera dany token presetu (bez rozróżniania wielkości liter). */
export function hasCutFormulaToken(value: string | null | undefined, token: string): boolean {
    const key = token.toLocaleLowerCase("pl-PL");
    return cutFormulaTokens(value).some((t) => t.toLocaleLowerCase("pl-PL") === key);
}

/**
 * Przełącza znacznik w polu: wielokrotny wybór dodaje/usuwa znacznik zachowując resztę tekstu,
 * pojedynczy wybór zastępuje wartość (ponowne tapnięcie czyści pole).
 */
export function toggleCutFormulaToken(value: string | null | undefined, token: string, single = false): string {
    const present = hasCutFormulaToken(value, token);
    if (single) return present ? "" : token;
    const key = token.toLocaleLowerCase("pl-PL");
    const tokens = cutFormulaTokens(value);
    return (present ? tokens.filter((t) => t.toLocaleLowerCase("pl-PL") !== key) : [...tokens, token]).join(TOKEN_SEPARATOR);
}
