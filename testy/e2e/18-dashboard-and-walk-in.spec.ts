import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

test.describe("Pulpit i walk-in — Administrator", () => {
    useRole("admin");

    test("pulpit z „Wolni teraz”, bez wykresu godzinowego", async ({ page }) => {
        await visit(page, "/admin");
        await expectNoHorizontalScroll(page);
        await expect(page.getByRole("heading", { name: "Wolni teraz" })).toBeVisible();
        await expect(page.getByRole("button", { name: /ktokolwiek/i })).toBeVisible();
        await expect(page.getByText(/obrót w czasie/i)).toHaveCount(0);
    });

    test("kafel wolnego barbera otwiera okno usług mieszczących się w oknie", async ({ page }) => {
        await visit(page, "/admin");
        const tile = page.getByRole("button", { name: /dodaj walk-in/i }).first();
        test.skip((await tile.count()) === 0, "Brak wolnych barberów teraz.");
        await tile.click();
        const dialog = page.getByRole("dialog", { name: /walk-in/i });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByText(/usługi mieszczące się w oknie/i)).toBeVisible();
        await page.keyboard.press("Escape");
    });

    test("„Na fotel” zapisuje i rozpoczyna wizytę", async ({ page }) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        await visit(page, "/admin");
        const tile = page.getByRole("button", { name: /wolny teraz.*dodaj walk-in/i }).first();
        test.skip((await tile.count()) === 0, "Nikt nie jest wolny teraz.");
        await tile.click();
        await page.getByRole("dialog", { name: /walk-in/i }).getByRole("button", { name: "Na fotel" }).click();
        await expect(page.getByText(/klient na fotelu/i)).toBeVisible({ timeout: 20_000 });
    });

    test("walk-in bez domyślnej usługi, wyłączony barber z powodem, „Inny dzień” otwiera formularz wizyty", async ({ page }) => {
        await visit(page, "/admin");
        const heading = page.getByRole("heading", { name: "Wolni teraz" });
        await expect(heading).toBeVisible();
        const board = heading.locator("xpath=ancestor::div[contains(@class, 'flex flex-col')][1]");
        const disabled = board.locator("ul li button[disabled]");
        for (let i = 0; i < (await disabled.count()); i++) {
            await expect(disabled.nth(i)).toHaveAttribute("aria-label", /: .+/);
        }
        const enabled = board.locator("ul li button:not([disabled])");
        test.skip((await enabled.count()) === 0, "Żaden barber nie jest teraz wolny.");
        await enabled.first().click();
        const dialog = page.getByRole("dialog", { name: /^Walk-in:/ });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole("checkbox", { checked: true })).toHaveCount(0);
        await dialog.getByRole("button", { name: "Inny dzień" }).click();
        await expect(page).toHaveURL(/\/admin\/calendar\?date=\d{4}-\d{2}-\d{2}/);
        await expect(page.getByRole("dialog", { name: "Nowa Wizyta w Salonie" })).toBeVisible();
        await page.keyboard.press("Escape");
        await page.reload();
        await expect(page.getByRole("dialog", { name: "Nowa Wizyta w Salonie" })).toHaveCount(0);
    });

    test("pulpit: „Nowa wizyta” otwiera formularz z siatką godzin z grafiku", async ({ page }) => {
        await visit(page, "/admin");
        await page.getByRole("button", { name: "Nowa wizyta", exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "Nowa Wizyta w Salonie" });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByTestId("new-appointment-services")).toBeVisible();
        await expect(dialog.getByText("Sprawdzam grafik…")).toHaveCount(0, { timeout: 15_000 });
        const grid = dialog.getByTestId("manual-slot-grid");
        if (await grid.count()) {
            for (const state of ["busy", "short", "past"]) {
                const tiles = grid.locator(`[data-state="${state}"]`);
                if (await tiles.count()) await expect(tiles.first()).toBeDisabled();
            }
        }
        await expectNoHorizontalScroll(page);
        await dialog.getByRole("button", { name: "Anuluj" }).click();
        await expect(dialog).toBeHidden();
    });

    test("walk-in na później: kandydaci w nadgodzinach są oznaczeni na czerwono i wymagają potwierdzenia", async ({ page }) => {
        await visit(page, "/admin/calendar");
        await page.keyboard.press("k");
        const dialog = page.getByRole("dialog", { name: /Walk-in/ });
        await expect(dialog).toBeVisible();
        const overtime = dialog.getByTestId("walkin-overtime-candidate").first();
        await page.waitForTimeout(1500);
        test.skip((await overtime.count()) === 0, "Teraz nikt nie ma terminu wyłącznie w nadgodzinach.");
        await overtime.click();
        await expect(dialog.getByTestId("walkin-overtime-confirm")).toBeVisible();
        await dialog.getByRole("button", { name: "Wróć" }).click();
        await expect(dialog.getByTestId("walkin-overtime-confirm")).toHaveCount(0);
    });
});
