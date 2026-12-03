import type { Page } from "@playwright/test";
import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";

useRole("admin");

const MODULES = [
    "/admin",
    "/admin/calendar",
    "/admin/reservations",
    "/admin/users",
    "/admin/communications",
    "/admin/cms",
    "/admin/transactions",
    "/admin/reports",
    "/admin/services",
    "/admin/services/promotions",
    "/admin/membership",
    "/admin/staff",
    "/admin/staff/roles",
    "/admin/settings",
    "/admin/audit",
];

const sideNav = (page: Page) => page.getByRole("navigation", { name: "Moduły panelu" });

test.describe("Panel administratora", () => {
    for (const path of MODULES) {
        test(`moduł ${path} renderuje się bez poziomego przewijania`, async ({ page }) => {
            await visit(page, path);
            await expectNoHorizontalScroll(page);
        });
    }

    test("magazyn usunięty: brak w nawigacji, /admin/inventory → 404", async ({ page }) => {
        await visit(page, "/admin");
        await expect(page.getByRole("link", { name: /magazyn/i })).toHaveCount(0);
        await expect(page.locator('a[href^="/admin/inventory"]')).toHaveCount(0);
        const res = await page.goto("/admin/inventory");
        expect(res?.status()).toBe(404);
    });

    test("nawigacja boczna (desktop) przechodzi do modułów z grupy „Dziś”", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop", "Pełny pasek boczny od 1280 px.");
        await visit(page, "/admin");
        await sideNav(page).getByRole("link", { name: "Kalendarz" }).click();
        await expect(page).toHaveURL(/\/admin\/calendar/);
        await sideNav(page).getByRole("link", { name: "Pulpit" }).click();
        await expect(page).toHaveURL(/\/admin$/);

        for (const name of ["Baza Klientów", "Transakcje", "Raporty", "Usługi", "Pracownicy i Grafiki", "Ustawienia"]) {
            const link = sideNav(page).getByRole("link", { name, exact: true });
            if (!(await link.isVisible())) continue;
            await link.click();
            await expect(page).toHaveURL(/\/admin\//);
        }
    });

    test("nawigacja dolna (telefon / tablet pionowo): „Pokaż wszystkie moduły” otwiera listę", async ({ page }, info) => {
        test.skip(!["mobile", "tablet-portrait"].includes(info.project.name), "Dolna nawigacja poniżej lg.");
        await visit(page, "/admin");
        const bottom = page.getByRole("navigation", { name: "Nawigacja mobilna" });
        await expect(bottom).toBeVisible();
        await bottom.getByRole("button", { name: "Pokaż wszystkie moduły" }).click();
        const sheet = page.getByRole("dialog").last();
        await expect(sheet).toBeVisible();
        await sheet.getByRole("link", { name: "Transakcje" }).click();
        await expect(page).toHaveURL(/\/admin\/transactions/);
    });

    test("kalendarz: przełączanie Dzień / Tydzień / Miesiąc (klik i skróty D/W/M)", async ({ page }, info) => {
        await visit(page, "/admin/calendar");
        const views = page.getByRole("group", { name: "Widok kalendarza" });
        test.skip(!(await views.isVisible()), "Przełącznik widoku ukryty w tym układzie (agenda mobilna).");
        for (const v of ["Tydzień", "Miesiąc", "Dzień"]) {
            const b = views.getByRole("button", { name: v, exact: true });
            await b.click();
            await expect(b).toHaveAttribute("aria-pressed", "true");
        }
        if (info.project.name === "desktop") {
            await page.locator("body").press("w");
            await expect(views.getByRole("button", { name: "Tydzień", exact: true })).toHaveAttribute("aria-pressed", "true");
            await page.locator("body").press("d");
            await expect(views.getByRole("button", { name: "Dzień", exact: true })).toHaveAttribute("aria-pressed", "true");
        }
        await expectNoHorizontalScroll(page);
    });

    test("walk-in: okno najbliższego wolnego barbera otwiera się i zamyka Esc", async ({ page }) => {
        await visit(page, "/admin/calendar");
        await page.getByRole("button", { name: /walk-in/i }).filter({ visible: true }).first().click();
        const dialog = page.getByRole("dialog", { name: /walk-in/i });
        await expect(dialog).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
    });

    test("karta klienta 360°: otwiera się z bazy klientów, zakładki działają", async ({ page }) => {
        await visit(page, "/admin/users");
        const open = page.getByRole("link", { name: "Otwórz pełną kartę klienta CRM 360°" }).filter({ visible: true });
        test.skip((await open.count()) === 0, "Brak klientów w bazie.");
        await open.first().click();
        await expect(page).toHaveURL(/\/admin\/users\/[^/]+$/);
        const tablist = page.getByRole("tablist", { name: "Sekcje karty klienta" });
        await expect(tablist).toBeVisible();
        const tabs = tablist.getByRole("tab");
        const n = await tabs.count();
        expect(n).toBeGreaterThan(1);
        for (let i = 0; i < n; i++) {
            await tabs.nth(i).click();
            await expect(tabs.nth(i)).toHaveAttribute("aria-selected", "true");
        }
        await expect(page.getByText(/^Produkty$/)).toHaveCount(0);
        await expectNoHorizontalScroll(page);
    });

    test("paleta poleceń: Ctrl/⌘+K, bez akcji magazynu, Esc zamyka", async ({ page }, info) => {
        test.skip(info.project.name === "mobile", "Skrót klawiaturowy na urządzeniach z klawiaturą.");
        await visit(page, "/admin");
        await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
        const dialog = page.getByRole("dialog").filter({ has: page.getByRole("combobox").or(page.getByRole("textbox")) }).last();
        await expect(dialog).toBeVisible();
        await page.keyboard.type("magazyn");
        await expect(dialog.getByText(/nowy produkt w magazynie/i)).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
    });

    test("promocje: formularz obejmuje wyłącznie usługi", async ({ page }) => {
        await visit(page, "/admin/services/promotions");
        await page.getByRole("button", { name: /utwórz promocję/i }).click();
        const target = page.getByLabel(/czego dotyczy promocja/i);
        await expect(target).toBeVisible();
        const options = await target.locator("option").allTextContents();
        expect(options.join(" | ")).not.toMatch(/kosmetyk/i);
        expect(options.length).toBe(3);
        await page.keyboard.press("Escape");
    });

    test("raporty i pulpit: brak liczników sprzedaży kosmetyków", async ({ page }) => {
        await visit(page, "/admin");
        await expect(page.getByText(/kosmetyki:/i)).toHaveCount(0);
        await visit(page, "/admin/reports");
        await expect(page.getByText(/sprzedaż pos|kosmetyki & sprzedaż/i)).toHaveCount(0);
        await visit(page, "/admin/transactions");
        await expect(page.getByRole("option", { name: /^produkty$/i })).toHaveCount(0);
    });
});
