/**
 * Bezpieczny cel przekierowania po logowaniu / z linku e-mail: tylko ścieżka w obrębie tej aplikacji.
 * Odrzuca adresy zewnętrzne i sztuczki przeglądarek: `//evil.com`, `/\evil.com` (przeglądarka zamienia `\` na `/`),
 * `javascript:`, znaki sterujące (tab/enter wycinane przez parser URL) i zakodowane ukośniki na początku.
 */
export function safeInternalPath(raw: string | null | undefined, fallback = "/"): string {
    if (!raw) return fallback;
    const value = raw.trim();
    if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
    if (/[\u0000-\u001f\u007f\\]/.test(value)) return fallback;
    if (/^\/(%2f|%5c)/i.test(value)) return fallback;
    try {
        const base = "https://freshcut.invalid";
        const url = new URL(value, base);
        if (url.origin !== base) return fallback;
        return `${url.pathname}${url.search}${url.hash}`;
    } catch {
        return fallback;
    }
}
