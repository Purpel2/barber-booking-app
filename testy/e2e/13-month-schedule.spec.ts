import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

test.describe("Administrator", () => {
    useRole("admin");

    test("tablica miesiąca: narzędzie maluje komórkę, szkic przetrwa odświeżenie, odrzucenie czyści", async ({ page }) => {
        await visit(page, "/admin/staff?tab=grafik");
        const planner = page.getByTestId("month-planner");
        await expect(planner).toBeVisible();
        await expect(planner.getByText("Wczytuję grafik…")).toHaveCount(0, { timeout: 20_000 });
        await expectNoHorizontalScroll(page);
        await planner.getByRole("radio", { name: "Wolne" }).click();

        const cell = planner.locator("button[data-cell]:not([disabled])").filter({ visible: true }).first();
        test.skip((await cell.count()) === 0, "Brak edytowalnych dni (wszystkie miniony / urlop).");
        const key = await cell.getAttribute("data-cell");
        await cell.click();
        const changed = planner.locator(`button[data-cell="${key}"]`).filter({ visible: true }).first();
        await expect(changed).toHaveAttribute("data-changed", "true");
        await expect(planner.getByText(/Zmienione dni: 1/)).toBeVisible();

        await page.reload();
        await expect(page.getByTestId("month-planner").getByText("Wczytuję grafik…")).toHaveCount(0, { timeout: 20_000 });
        await expect(page.getByTestId("month-planner").getByText(/Zmienione dni: 1/)).toBeVisible();
        await page.getByRole("button", { name: "Odrzuć szkic" }).click();
        await expect(page.getByTestId("month-planner").getByText(/Zmienione dni: 0/)).toBeVisible();
    });

    test("szablony zmian: lista z godzinami i przerwami", async ({ page }) => {
        await visit(page, "/admin/staff?tab=grafik");
        await page.getByRole("button", { name: "Szablony zmian" }).click();
        const dialog = page.getByRole("dialog", { name: "Szablony zmian" });
        await expect(dialog.getByRole("list", { name: "Szablony zmian" })).toBeVisible();
        await dialog.getByRole("button", { name: "Zamknij okno dialogowe" }).click();
    });

    test("zapis grafiku z kolizją pokazuje decyzje: Zostaw / Powiadom / Przenieś", async ({ page }, info) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        test.skip(info.project.name !== "desktop", "Tablica na desktopie.");
        await visit(page, "/admin/staff?tab=grafik");
        const planner = page.getByTestId("month-planner");
        await expect(planner.getByText("Wczytuję grafik…")).toHaveCount(0, { timeout: 20_000 });
        const withVisits = planner.getByTestId("month-grid").locator('button[data-cell]:not([disabled])[aria-label*="wizyty:"]').first();
        test.skip((await withVisits.count()) === 0, "Brak wizyt w edytowalnych dniach tego miesiąca.");
        await planner.getByRole("radio", { name: "Wolne" }).click();
        await withVisits.click();
        await planner.getByRole("button", { name: "Zapisz grafik" }).click();
        const dialog = page.getByRole("dialog", { name: "Wizyty poza nowym grafikiem" });
        await expect(dialog).toBeVisible({ timeout: 15_000 });
        await expect(dialog.getByRole("radio", { name: "Zostaw (wydłuż zmianę)" }).first()).toHaveAttribute("aria-checked", "true");
        await expect(dialog.getByRole("radio", { name: "Powiadom klienta" }).first()).toBeVisible();
        await dialog.getByRole("button", { name: "Wróć do grafiku" }).click();
        await planner.getByRole("button", { name: "Odrzuć szkic" }).click();
    });
});

test.describe("Publicznie", () => {
    test("nieprawidłowy link propozycji zmiany – 404, bez opcji zmiany/zwrotu", async ({ page }) => {
        const res = await page.goto("/wizyta/nieprawidlowy-token-1234567890");
        expect(res?.status()).toBe(404);
        await expect(page.getByRole("button", { name: /Odwołaj ze zwrotem|Wybierz nowy termin/ })).toHaveCount(0);
    });
});
