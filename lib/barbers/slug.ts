const PL: Record<string, string> = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };

export const BARBER_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const BARBER_SLUG_MAX = 60;

/** Slug barbera z imienia: małe litery, bez polskich znaków, słowa łączone myślnikiem. */
export function slugifyBarberName(name: string): string {
    const s = name
        .toLowerCase()
        .replace(/[ąćęłńóśźż]/g, (c) => PL[c] ?? c)
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, BARBER_SLUG_MAX)
        .replace(/-+$/g, "");
    return s || "barber";
}

/** Pierwszy wolny wariant: adam, adam-2, adam-3… (`taken` — czy slug jest już zajęty przez innego barbera). */
export async function firstFreeSlug(base: string, taken: (slug: string) => Promise<boolean>): Promise<string> {
    if (!(await taken(base))) return base;
    for (let i = 2; i < 1000; i++) {
        const candidate = `${base}-${i}`;
        if (!(await taken(candidate))) return candidate;
    }
    return `${base}-${Date.now().toString(36)}`;
}
