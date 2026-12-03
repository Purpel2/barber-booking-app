export interface ComboCandidateService {
    id: string;
    name: string;
    price: number;
    discountedPrice?: number;
    comboItemIds?: string[];
}

export interface ComboSuggestion {
    combo: ComboCandidateService;
    replaceIds: string[];
    separateTotal: number;
    comboPrice: number;
    savings: number;
}

const effective = (s: { price: number; discountedPrice?: number }) => s.discountedPrice ?? s.price;

/** Pakiet tańszy niż wybrane osobno usługi, które w całości zawiera (największa oszczędność) albo null. */
export function findComboSuggestion(selected: ComboCandidateService[], all: ComboCandidateService[]): ComboSuggestion | null {
    if (selected.length < 2) return null;
    const selectedIds = new Set(selected.map((s) => s.id));
    let best: ComboSuggestion | null = null;
    for (const combo of all) {
        const items = combo.comboItemIds ?? [];
        if (items.length < 2 || selectedIds.has(combo.id)) continue;
        if (!items.every((id) => selectedIds.has(id))) continue;
        const separateTotal = selected.filter((s) => items.includes(s.id)).reduce((acc, s) => acc + effective(s), 0);
        const comboPrice = effective(combo);
        const savings = Math.round((separateTotal - comboPrice) * 100) / 100;
        if (savings <= 0) continue;
        if (!best || savings > best.savings) best = { combo, replaceIds: items, separateTotal, comboPrice, savings };
    }
    return best;
}
