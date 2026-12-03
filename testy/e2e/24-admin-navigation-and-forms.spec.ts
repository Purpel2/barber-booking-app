import { test, expect, visit, useRole } from "./support/fixtures";

test.describe("Nawigacja panelu, role i okna — Administrator", () => {
    useRole("admin");

    test("opisowe etykiety grafiku", async ({ page }) => {
        await visit(page, "/admin/staff");
        await expect(page.getByRole("button", { name: /kopiuj tydzień/i })).toHaveCount(0);
        const copy = page.getByRole("button", { name: /powiel zmiany na kolejny tydzień/i });
        test.skip((await copy.count()) === 0, "Brak barberów.");
        await expect(copy.first()).toBeVisible();
    });

    test("kolor roli tylko z palety, z nazwą koloru", async ({ page }) => {
        await visit(page, "/admin/staff/roles");
        const create = page.getByRole("button", { name: /nowa rola|utwórz rolę|dodaj rolę/i });
        test.skip((await create.count()) === 0, "Brak przycisku tworzenia roli.");
        await create.first().click();
        await expect(page.getByRole("button", { name: "Kolor: Błękit" })).toBeVisible();
        await expect(page.locator('input[type="color"]')).toHaveCount(0);
    });

    test("okno z wpisanymi danymi: kliknięcie w tło nie zamyka, Esc pyta o odrzucenie", async ({ page }) => {
        await visit(page, "/admin/calendar");
        await page.getByRole("button", { name: "Nowa wizyta" }).filter({ visible: true }).first().click();
        const dialog = page.getByRole("dialog", { name: "Nowa Wizyta w Salonie" });
        await dialog.getByLabel("Szukaj usługi").fill("strzy");
        await page.mouse.click(5, 5);
        await expect(dialog).toBeVisible();
        await page.keyboard.press("Escape");
        const confirm = page.getByRole("alertdialog", { name: "Odrzucić niezapisane zmiany?" });
        await expect(confirm).toBeVisible();
        await confirm.getByRole("button", { name: "Wróć do edycji" }).click();
        await expect(dialog.getByLabel("Szukaj usługi")).toHaveValue("strzy");
        await page.keyboard.press("Escape");
        await confirm.getByRole("button", { name: "Odrzuć zmiany" }).click();
        await expect(dialog).toBeHidden();
    });

    test("menu: Portfolio jako osobna pozycja; adres /admin/cms?tab=portfolio przekierowuje", async ({ page }) => {
        await visit(page, "/admin/cms?tab=portfolio");
        await expect(page).toHaveURL(/\/admin\/portfolio(\?.*)?$/);
        await expect(page.getByRole("heading", { name: "Portfolio", level: 1 })).toBeVisible();
        await visit(page, "/admin/cms");
        await expect(page.getByRole("tab", { name: /^Portfolio/ })).toHaveCount(0);
    });

    test("paleta Ctrl+K: domyślnie tylko nawigacja; akcje po przełączeniu", async ({ page }) => {
        await visit(page, "/admin");
        await page.keyboard.press("Control+k");
        const dialog = page.getByRole("dialog", { name: "Paleta poleceń i wyszukiwarka" });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByTestId("palette-scope-nav")).toHaveAttribute("aria-checked", "true");
        await dialog.getByRole("textbox", { name: "Szukaj w palecie poleceń" }).fill("walk");
        await expect(dialog.getByText("Walk-in", { exact: true })).toHaveCount(0);
        await dialog.getByTestId("palette-scope-all").click();
        await expect(dialog.getByTestId("palette-scope-all")).toHaveAttribute("aria-checked", "true");
        await expect(dialog.getByText("Walk-in", { exact: true })).toBeVisible();
        await dialog.getByText("Walk-in", { exact: true }).click();
        await expect(page).toHaveURL(/\/admin\/calendar/);
        await expect(page.getByRole("dialog")).toBeVisible({ timeout: 15_000 });
    });

    test("Portfolio w grupie Zespół", async ({ page }) => {
        await visit(page, "/admin");
        const nav = page.getByRole("navigation").first();
        const team = nav.getByRole("button", { name: /Zespół/ }).first();
        if ((await team.getAttribute("aria-expanded")) === "false") await team.click();
        await expect(nav.getByRole("link", { name: /Portfolio/ }).first()).toBeVisible();
    });
});
