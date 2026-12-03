import type { ServiceCategory } from "@prisma/client";

export const SERVICE_CATEGORY_LABEL: Record<ServiceCategory, string> = {
    HAIR: "Włosy",
    BEARD: "Broda",
    COMBO: "Pakiety Combo",
    CARE: "Pielęgnacja & SPA",
};

export const SERVICE_CATEGORY_ORDER: ServiceCategory[] = ["HAIR", "BEARD", "COMBO", "CARE"];

/** Unikalne kategorie w kolejności kanonicznej. */
export function distinctCategories(categories: ServiceCategory[]): ServiceCategory[] {
    const set = new Set(categories);
    return SERVICE_CATEGORY_ORDER.filter((c) => set.has(c));
}

const DIACRITICS_RE = new RegExp("\\p{Diacritic}", "gu");

export interface CategoryGroup<T> {
    category: ServiceCategory;
    label: string;
    items: T[];
}

/**
 * Grupuje usługi po kategorii w stałej kolejności, z pominięciem pustych grup.
 * `query` filtruje po nazwie bez rozróżniania wielkości liter i polskich znaków.
 */
export function groupByCategory<T extends { category: ServiceCategory; name: string }>(items: T[], query = ""): CategoryGroup<T>[] {
    const fold = (v: string) => v.toLocaleLowerCase("pl-PL").normalize("NFD").replace(DIACRITICS_RE, "").replace(/ł/g, "l");
    const q = fold(query.trim());
    const matching = q ? items.filter((i) => fold(i.name).includes(q)) : items;
    return SERVICE_CATEGORY_ORDER.map((category) => ({
        category,
        label: SERVICE_CATEGORY_LABEL[category],
        items: matching.filter((i) => i.category === category),
    })).filter((g) => g.items.length > 0);
}
