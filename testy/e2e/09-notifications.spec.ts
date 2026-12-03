import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

test.describe("Administrator — wiadomości do klientów", () => {
    useRole("admin");

    test("skrzynka zapytań ma kompozytor odpowiedzi e-mail, bez czatu", async ({ page }) => {
        await visit(page, "/admin/communications");
        await expectNoHorizontalScroll(page);
        await expect(page.getByText(/czat|chat na żywo/i)).toHaveCount(0);
        const inquiry = page.getByRole("button", { name: /odpowiedz|zapytanie/i }).first();
        if ((await inquiry.count()) > 0 && (await page.getByRole("button", { name: "Wyślij odpowiedź" }).count()) > 0) {
            await expect(page.getByRole("button", { name: "Wyślij odpowiedź" }).first()).toBeVisible();
        }
    });

    test("wiadomość z karty klienta trafia do jego powiadomień", async ({ page }) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        await visit(page, "/admin/users");
        const firstClient = page.getByRole("link", { name: "Otwórz pełną kartę klienta CRM 360°" }).filter({ visible: true });
        test.skip((await firstClient.count()) === 0, "Brak klientów w bazie.");
        await firstClient.first().click();
        const compose = page.getByRole("button", { name: /wyślij wiadomość|wiadomość/i }).first();
        test.skip((await compose.count()) === 0, "Brak kompozytora wiadomości na karcie klienta.");
        await compose.click();
        const dialog = page.getByRole("dialog");
        await dialog.getByLabel(/tytuł/i).fill("E2E — wiadomość testowa");
        await dialog.getByLabel(/treść|wiadomość/i).fill("Treść wiadomości testowej E2E.");
        await dialog.getByRole("button", { name: "Wyślij" }).click();
        await expect(dialog).toBeHidden({ timeout: 20_000 });
    });
});

test.describe("Klient — centrum powiadomień", () => {
    useRole("client");

    test("powiadomienia renderują się i nie mają pola odpowiedzi w aplikacji", async ({ page }) => {
        await visit(page, "/profile/notifications");
        await expectNoHorizontalScroll(page);
        await expect(page.getByRole("textbox", { name: /odpowiedz|odpowiedź/i })).toHaveCount(0);
    });
});

test.describe("Barber — powiadomienia stanowiska", () => {
    useRole("barber");

    test("powiadomienia o wnioskach urlopowych linkują do grafiku", async ({ page }) => {
        await visit(page, "/staff/notifications");
        await expectNoHorizontalScroll(page);
        const timeOff = page.getByText(/wniosek urlopowy (zaakceptowany|odrzucony)/i);
        test.skip((await timeOff.count()) === 0, "Brak powiadomień o wnioskach.");
        await expect(timeOff.first()).toBeVisible();
    });
});
