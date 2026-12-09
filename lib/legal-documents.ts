/** Rodzaje dokumentów prawnych udostępnianych w stopce strony. */
export type LegalDocumentKind = "terms" | "privacy";

export interface LegalDocumentDef {
    kind: LegalDocumentKind;
    /** Nazwa w panelu ustawień. */
    title: string;
    /** Etykieta linku w stopce. */
    footerLabel: string;
    /** Plik dołączony do aplikacji, używany, gdy w panelu nic nie wgrano. */
    fallbackHref: string;
}

export const LEGAL_DOCUMENTS: readonly LegalDocumentDef[] = [
    { kind: "privacy", title: "Polityka prywatności", footerLabel: "PRYWATNOŚĆ", fallbackHref: "/dokumenty/polityka-prywatnosci.pdf" },
    { kind: "terms", title: "Regulamin", footerLabel: "REGULAMIN", fallbackHref: "/dokumenty/regulamin.pdf" },
] as const;

/** Maksymalny rozmiar wgrywanego PDF (limit żądania serwera to 5 MB). */
export const LEGAL_PDF_MAX_BYTES = 4 * 1024 * 1024;

/** Zawęża wartość z formularza do znanego rodzaju dokumentu. */
export function isLegalDocumentKind(value: unknown): value is LegalDocumentKind {
    return value === "terms" || value === "privacy";
}

/** Sprawdza sygnaturę pliku PDF („%PDF-” na początku), niezależnie od rozszerzenia i typu MIME podanego przez przeglądarkę. */
export function looksLikePdf(bytes: Uint8Array): boolean {
    return bytes.length > 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
}

/** Link do dokumentu: wgrany plik albo domyślny z aplikacji. */
export function legalDocumentHref(kind: LegalDocumentKind, uploadedUrl: string | null | undefined): string {
    const def = LEGAL_DOCUMENTS.find((d) => d.kind === kind);
    return uploadedUrl?.trim() || def?.fallbackHref || "/";
}
