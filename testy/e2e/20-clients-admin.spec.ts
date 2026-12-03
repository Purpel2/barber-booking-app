import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";

test.describe("Klienci i rejestr rezerwacji w panelu — Administrator", () => {
    useRole("admin");

    test("baza klientów mieści się bez przewijania w poziomie", async ({ page }) => {
        await visit(page, "/admin/users");
        await expectNoHorizontalScroll(page);
        const table = page.locator("table").first();
        test.skip((await table.count()) === 0 || !(await table.isVisible()), "Widok kart (wąski ekran).");
        const overflow = await table.evaluate((t) => (t.parentElement ? t.parentElement.scrollWidth - t.parentElement.clientWidth : 0));
        const width = page.viewportSize()?.width ?? 0;
        if (width >= 1280) expect(overflow, "Tabela klientów przewija się w poziomie").toBeLessThanOrEqual(1);
    });

    test("jeden przycisk edycji ostrzeżeń z historią i wymaganym powodem", async ({ page }) => {
        await visit(page, "/admin/users");
        const edit = page.getByRole("button", { name: /edytuj ostrzeżenia/i }).filter({ visible: true }).first();
        test.skip((await edit.count()) === 0, "Kolumna ostrzeżeń ukryta przy tej szerokości.");
        await expect(page.getByRole("button", { name: /cofnij ostrzeżenie|wyzeruj wszystkie/i })).toHaveCount(0);
        await edit.click();
        const dialog = page.getByRole("dialog", { name: "Edytuj ostrzeżenia" });
        await expect(dialog.getByRole("heading", { name: "Historia" })).toBeVisible({ timeout: 15_000 });
        await dialog.getByRole("radio", { name: /dodaj ostrzeżenie/i }).click();
        await expect(dialog.getByRole("button", { name: "Zapisz zmianę" })).toBeDisabled();
        await page.keyboard.press("Escape");
    });

    test("karta klienta 360° pozwala odwołać / przenieść nadchodzącą wizytę", async ({ page }) => {
        await visit(page, "/admin/users");
        const open = page.getByRole("link", { name: "Otwórz pełną kartę klienta CRM 360°" }).filter({ visible: true });
        test.skip((await open.count()) === 0, "Brak klientów.");
        await open.first().click();
        const tab = page.getByRole("tab", { name: /wizyty/i });
        if ((await tab.count()) > 0) await tab.first().click();
        const manage = page.getByRole("button", { name: /odwołaj \/ przenieś/i }).first();
        test.skip((await manage.count()) === 0, "Klient nie ma nadchodzącej wizyty.");
        await manage.click();
        await expect(page.getByRole("dialog", { name: /szczegóły wizyty/i })).toBeVisible({ timeout: 15_000 });
    });

    test("„Umów ponownie” — 14 dni, „Dowolny barber”, kolejne dni", async ({ page }) => {
        await visit(page, "/admin/users");
        const rebook = page.getByRole("button", { name: /umów ponownie/i }).filter({ visible: true });
        test.skip((await rebook.count()) === 0, "Brak klientów z zakończoną wizytą.");
        await rebook.first().click();
        const dialog = page.getByRole("dialog", { name: /^Umów ponownie/ });
        await expect(dialog).toBeVisible();
        const select = dialog.getByRole("combobox");
        test.skip((await select.count()) === 0, "Klient bez historii wizyt.");
        await expect(select.locator("option").first()).toHaveText(/Dowolny barber/);
        await select.selectOption({ index: 0 });
        await expect(dialog.getByText(/Szukam|Aktualizuję/)).toHaveCount(0, { timeout: 15_000 });
        const range = dialog.getByText(/^\d{1,2} \S+ – \d{1,2} \S+$/);
        const before = await range.textContent();
        await dialog.getByRole("button", { name: /Kolejne dni/ }).click();
        await expect(range).not.toHaveText(before ?? "", { timeout: 15_000 });
        await expectNoHorizontalScroll(page);
    });

    test("wiadomość dopasowana do konta ma link do profilu klienta", async ({ page }) => {
        await visit(page, "/admin/communications");
        await page.getByRole("tab", { name: /^Wiadomości/ }).click();
        const tabs = page.getByRole("tablist", { name: "Status wiadomości" });
        const list = tabs.locator("xpath=ancestor::div[contains(@class, 'rounded-2xl')][1]").locator("ul");
        for (const name of [/^Nowe/, /^Odpowiedziane/, /^Archiwum/]) {
            await tabs.getByRole("tab", { name }).click();
            const items = list.locator("li button").filter({ visible: true });
            for (let i = 0; i < Math.min(await items.count(), 10); i++) {
                await items.nth(i).click();
                const link = page.getByTestId("inbox-client-profile");
                if (await link.count()) {
                    await expect(link).toHaveAttribute("href", /^\/admin\/users\/[^/]+$/);
                    return;
                }
            }
        }
        test.skip(true, "Żadna wiadomość nie pasuje do konta klienta.");
    });

    test("rejestr rezerwacji — ikony kategorii, link do profilu w szczegółach", async ({ page }) => {
        await visit(page, "/admin/reservations");
        const row = page.locator("tbody tr, [role='row']").filter({ visible: true }).nth(1);
        test.skip((await row.count()) === 0, "Brak rezerwacji.");
        await row.click();
        const link = page.getByTestId("appointment-client-profile");
        await expect(link).toBeVisible({ timeout: 10_000 });
        await expect(link).toHaveAttribute("href", /^\/admin\/users\/[^/]+$/);
    });
});
