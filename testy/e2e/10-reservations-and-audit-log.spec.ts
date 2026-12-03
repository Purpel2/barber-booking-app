import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

useRole("admin");

test.describe("Rejestr rezerwacji", () => {
    test("pozycja „Rezerwacje” w grupie Dziś prowadzi do rejestru", async ({ page }) => {
        await visit(page, "/admin");
        const link = page.getByRole("link", { name: /^rezerwacje$/i }).first();
        test.skip((await link.count()) === 0 || !(await link.isVisible()), "Nawigacja boczna ukryta w tym widoku.");
        await link.click();
        await expect(page).toHaveURL(/\/admin\/reservations$/);
    });

    test("filtry działają i nie ma masowego anulowania", async ({ page }) => {
        await visit(page, "/admin/reservations");
        await expectNoHorizontalScroll(page);
        await expect(page.getByRole("heading", { name: "Rezerwacje" })).toBeVisible();
        await page.getByLabel("Status wizyty").selectOption("CANCELLED");
        await page.waitForLoadState("networkidle").catch(() => undefined);
        await page.getByLabel("Status płatności").selectOption("PAID");
        await page.waitForLoadState("networkidle").catch(() => undefined);
        await expect(page.getByRole("button", { name: /anuluj zaznaczone|masowo/i })).toHaveCount(0);
    });

    test("kliknięcie wiersza otwiera szczegóły wizyty", async ({ page }) => {
        await visit(page, "/admin/reservations");
        const row = page.locator("tbody tr, [data-grid-card]").first();
        test.skip((await row.count()) === 0 || (await page.getByText("Brak rezerwacji dla wybranych filtrów.").count()) > 0, "Brak rezerwacji w domyślnym zakresie.");
        await row.click();
        await expect(page.getByRole("dialog", { name: /szczegóły wizyty/i })).toBeVisible({ timeout: 20_000 });
    });

    test("eksport CSV pobiera plik i trafia do dziennika zdarzeń", async ({ page }) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        await visit(page, "/admin/reservations");
        const exportBtn = page.getByRole("button", { name: /eksport csv/i });
        test.skip((await exportBtn.count()) === 0 || (await exportBtn.isDisabled()), "Brak uprawnienia eksportu lub danych.");
        const [download] = await Promise.all([page.waitForEvent("download"), exportBtn.click()]);
        expect(download.suggestedFilename()).toMatch(/^rezerwacje-\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/);

        await visit(page, "/admin/audit");
        await expect(page.locator("table tbody").getByText(/wyeksportowano dane/i).first()).toBeVisible();
    });
});

test.describe("Dziennik zdarzeń", () => {
    test("filtry dziennika działają bez błędów", async ({ page }) => {
        await visit(page, "/admin/audit");
        await expectNoHorizontalScroll(page);
        await page.getByLabel("Obiekt").selectOption("Reservation");
        await page.waitForLoadState("networkidle").catch(() => undefined);
        await expect(page.getByRole("heading", { name: "Dziennik zdarzeń" })).toBeVisible();
    });
});
