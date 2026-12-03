import { test as base, expect, type Page, type TestInfo } from "@playwright/test";
import fs from "node:fs";
import { hasRole, SKIP_NO_ROLE, storageStateFor, type E2ERole } from "./env";

const IGNORED_CONSOLE = [
    /Download the React DevTools/i,
    /\[Fast Refresh\]/i,
    /\[HMR\]/i,
    /Failed to load resource/i,
    /favicon/i,
    /Wake Lock/i,
];

interface Fixtures {
    pageErrors: string[];
}

export const test = base.extend<Fixtures>({
    pageErrors: [
        async ({ page }, use) => {
            const errors: string[] = [];
            page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
            page.on("console", (msg) => {
                if (msg.type() !== "error") return;
                const text = msg.text();
                if (IGNORED_CONSOLE.some((re) => re.test(text))) return;
                errors.push(`console.error: ${text}`);
            });
            page.on("response", (res) => {
                if (res.status() >= 500) errors.push(`HTTP ${res.status()}: ${res.request().method()} ${new URL(res.url()).pathname}`);
            });
            await use(errors);
            expect(errors, "Błędy JS / konsoli podczas testu").toEqual([]);
        },
        { auto: true },
    ],
});

export { expect };

/** Użyj zapisanej sesji danej roli w całym pliku/opisie; bez konta — skip. */
export function useRole(role: E2ERole) {
    const state = storageStateFor(role);
    test.use({ storageState: fs.existsSync(state) ? state : { cookies: [], origins: [] } });
    test.skip(!hasRole(role), SKIP_NO_ROLE(role));
}

/** Nazwa bieżącego projektu (desktop / tablet-landscape / tablet-portrait / mobile). */
export const projectName = (info: TestInfo) => info.project.name;
export const isMobileProject = (info: TestInfo) => info.project.name === "mobile";
export const isTabletProject = (info: TestInfo) => info.project.name.startsWith("tablet");

/** Strona żyje: brak ekranu błędu Next.js, brak białego ekranu, body ma treść. */
export async function expectHealthyPage(page: Page) {
    await expect(page.locator("nextjs-portal [data-nextjs-dialog], [data-nextjs-error-overlay]")).toHaveCount(0);
    await expect(page.getByText(/Application error|Unhandled Runtime Error|This page could not be found/i)).toHaveCount(0);
    const textLength = await page.locator("body").evaluate((b) => ((b as HTMLElement).innerText || "").trim().length);
    expect(textLength, "Pusta strona (biały ekran)").toBeGreaterThan(20);
}

/** Zero przewijania w poziomie (reguła projektu: 360–3440 px). */
export async function expectNoHorizontalScroll(page: Page) {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "Przewijanie w poziomie (px)").toBeLessThanOrEqual(1);
}

/** Wejście na stronę + podstawowe asercje zdrowia. */
export async function visit(page: Page, path: string) {
    const res = await page.goto(path, { waitUntil: "domcontentloaded" });
    expect(res?.status() ?? 200, `HTTP dla ${path}`).toBeLessThan(500);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await expectHealthyPage(page);
    return res;
}

/**
 * Sprawdza, czy przyciski w widoku mają co najmniej 44 px wysokości. Linki w tekście są pomijane (WCAG 2.5.8).
 * Asercja miękka: raportuje wszystkie naruszenia naraz.
 */
export async function expectTouchTargets(page: Page, scope = "main", min = 44) {
    const small = await page.locator(`${scope} button:visible, ${scope} [role="button"]:visible`).evaluateAll((els, minSize) => {
        const out: string[] = [];
        for (const el of els) {
            if (el.closest("[data-e2e-ignore-size]")) continue;
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0 || r.height >= minSize - 0.5) continue;
            const name = (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 40);
            out.push(`„${name}” ${Math.round(r.width)}×${Math.round(r.height)}`);
        }
        return out;
    }, min);
    expect.soft(small, `Przyciski niższe niż ${min}px`).toEqual([]);
}
