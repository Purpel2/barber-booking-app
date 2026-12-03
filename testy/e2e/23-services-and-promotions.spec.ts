import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

test.describe("Usługi i promocje — Administrator", () => {
    useRole("admin");

    test("kreator cen promocyjnych liczy cenę i blokuje cenę nie niższą od bazowej", async ({ page }) => {
        await visit(page, "/admin/services/promotions");
        await page.getByRole("button", { name: "Utwórz promocję", exact: true }).click();
        await page.getByRole("dialog", { name: "Utwórz promocję" }).getByRole("button", { name: /^Ceny promocyjne/ }).click();
        const dialog = page.getByRole("dialog", { name: "Nowe ceny promocyjne" });
        await expect(dialog).toBeVisible();
        await expectNoHorizontalScroll(page);

        const add = dialog.getByTestId("promo-candidate");
        test.skip((await add.count()) === 0, "Brak aktywnych usług w katalogu.");
        await add.first().click();

        await expect(dialog.getByText(/\(−15%\)/)).toBeVisible();

        await dialog.getByRole("combobox", { name: /^Tryb ceny/ }).first().selectOption("FIXED_PRICE");
        await dialog.getByLabel(/^Wartość/).first().fill("99999");
        await expect(dialog.getByText("Cena promocyjna musi być niższa od ceny bazowej.")).toBeVisible();
        await expect(dialog.getByRole("button", { name: "Utwórz promocję" })).toBeDisabled();

        await dialog.getByRole("button", { name: "Anuluj" }).click();
        await expect(dialog).toBeHidden();
    });

    test("zapis promocji z cenami i edycja z listy", async ({ page }) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        await visit(page, "/admin/services/promotions");
        await page.getByRole("button", { name: "Utwórz promocję", exact: true }).click();
        await page.getByRole("dialog", { name: "Utwórz promocję" }).getByRole("button", { name: /^Ceny promocyjne/ }).click();
        const dialog = page.getByRole("dialog", { name: "Nowe ceny promocyjne" });
        const name = `E2E ceny ${Date.now()}`;
        await dialog.getByLabel("Nazwa *").fill(name);
        const add = dialog.getByTestId("promo-candidate");
        test.skip((await add.count()) === 0, "Brak aktywnych usług w katalogu.");
        await add.first().click();
        await dialog.getByRole("button", { name: "Utwórz promocję" }).click();
        await expect(dialog).toBeHidden();

        const row = page.locator("tr, [role='row']").filter({ hasText: name, visible: true });
        if (await row.count()) {
            await expect(row).toContainText("1 usługa");
            await row.getByRole("button", { name: "Edytuj ceny promocyjne" }).click();
        } else {
            await expect(page.getByText(name).filter({ visible: true })).toBeVisible();
            await page.getByRole("button", { name: "Edytuj ceny promocyjne" }).filter({ visible: true }).first().click();
        }
        await expect(page.getByRole("dialog", { name: "Edytuj ceny promocyjne" })).toBeVisible();
    });

    test("ostrzeżenie, gdy czas + bufor nie pasuje do siatki 15 min", async ({ page }) => {
        await visit(page, "/admin/services");
        await page.getByRole("button", { name: /dodaj usługę/i }).first().click();
        const duration = page.getByLabel(/^Czas trwania usługi/);
        await duration.fill("20");
        await page.getByLabel("Bufor po wizycie (minuty)").fill("15");
        await expect(page.getByTestId("service-grid-warning")).toContainText("35 min");
        await page.getByLabel("Bufor po wizycie (minuty)").fill("10");
        await expect(page.getByTestId("service-grid-warning")).toHaveCount(0);
        await page.keyboard.press("Escape");
        const discard = page.getByRole("alertdialog", { name: "Odrzucić niezapisane zmiany?" });
        await expect(discard).toBeVisible();
        await discard.getByRole("button", { name: "Odrzuć zmiany" }).click();
        await expect(discard).toHaveCount(0);
    });

    test("jeden przycisk „Utwórz promocję” z wyborem typu i pickerem kategorii", async ({ page }) => {
        await visit(page, "/admin/services/promotions");
        await expect(page.getByRole("button", { name: "Ceny promocyjne", exact: true })).toHaveCount(0);
        await page.getByRole("button", { name: "Utwórz promocję", exact: true }).click();
        const chooser = page.getByRole("dialog", { name: "Utwórz promocję" });
        await expect(chooser.getByRole("button")).toHaveCount(3);
        await chooser.getByRole("button", { name: /^Ceny promocyjne/ }).click();
        const builder = page.getByRole("dialog", { name: "Nowe ceny promocyjne" });
        await expect(builder).toBeVisible();
        const selectCategory = builder.getByRole("button", { name: /^Zaznacz kategorię/ });
        test.skip((await selectCategory.count()) === 0, "Brak aktywnych usług.");
        await selectCategory.first().click();
        await expect(builder.getByText(/\(−15%\)/).first()).toBeVisible();
        await builder.getByRole("button", { name: "Anuluj" }).click();
        await expectNoHorizontalScroll(page);
    });
});
