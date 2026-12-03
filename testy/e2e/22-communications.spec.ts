import { test, expect, visit, useRole } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

test.describe("Komunikacja z klientami — Administrator", () => {
    useRole("admin");

    test("kampania domyślnie do wszystkich klientów; cron wyjaśniony prostym językiem", async ({ page }) => {
        await visit(page, "/admin/communications");
        await expect(page.getByText(/Wszyscy klienci/).first()).toBeVisible();
        await expect(page.getByText(/co 5 minut serwer wysyła kolejne/i)).toBeVisible();
    });

    test("kampania ma „Wyślij test do mnie”", async ({ page }) => {
        await visit(page, "/admin/communications");
        await page.getByRole("tab", { name: "Kampanie" }).click();
        await expect(page.getByRole("button", { name: "Wyślij test do mnie" })).toBeVisible();
    });

    test("skrzynka: zgłoszenie można zamknąć, wątek widoczny", async ({ page }) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        await visit(page, "/admin/communications");
        await page.getByRole("tab", { name: /^Wiadomości/ }).click();
        await page.getByRole("tablist", { name: "Status wiadomości" }).getByRole("tab", { name: /^Odpowiedziane/ }).click();
        const item = page.locator("main ul li button").filter({ visible: true }).first();
        test.skip((await item.count()) === 0, "Brak odpowiedzianych zgłoszeń.");
        await item.click();
        await expect(page.getByTestId("inbox-thread")).toBeVisible();
        await page.getByRole("button", { name: "Zamknij sprawę" }).click();
        await page.getByRole("tablist", { name: "Status wiadomości" }).getByRole("tab", { name: /^Zamknięte/ }).click();
        await expect(page.getByText(/Zamknięte przez salon/).first()).toBeVisible();
    });
});
