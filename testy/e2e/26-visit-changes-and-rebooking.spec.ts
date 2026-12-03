import { test, expect, visit, useRole } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

test.describe("Zmiana usług wizyty i kolejna wizyta — Barber", () => {
    useRole("barber");

    test("„Zmień usługi” przy kliencie w fotelu (zapis)", async ({ page }, info) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        test.skip(info.project.name !== "tablet-landscape", "Pełny przebieg raz.");
        await visit(page, "/staff/my-chair");
        const queue = page.getByRole("region", { name: "Kolejka klientów" });
        await queue.getByRole("tab", { name: /w fotelu/i }).click();
        const rows = queue.locator("[data-reservation-id]");
        test.skip((await rows.count()) === 0, "Brak klienta w fotelu.");
        await rows.first().click();
        await page.getByRole("button", { name: "Zmień usługi" }).filter({ visible: true }).first().click();
        const dialog = page.getByRole("dialog", { name: /^Zmień usługi/ });
        const unchecked = dialog.getByRole("checkbox", { checked: false });
        test.skip((await unchecked.count()) === 0, "Brak usług do dodania.");
        await unchecked.first().check();
        const summary = dialog.getByTestId("service-change-summary");
        await expect(summary).toContainText(/Koniec:/, { timeout: 10_000 });
        test.skip((await summary.getByText(/Koliduje/).count()) > 0, "Dodanie koliduje z następną wizytą.");
        const confirm = dialog.getByRole("checkbox", { name: /Potwierdzam przedłużenie/ });
        if (await confirm.count()) await confirm.check();
        await dialog.getByRole("button", { name: "Zapisz zmianę" }).click();
        await expect(page.getByText(/^Usługi zmienione/)).toBeVisible({ timeout: 15_000 });
    });
});

test.describe("Zmiana usług wizyty i kolejna wizyta — Recepcja", () => {
    useRole("admin");

    test("tydzień → pasek dni → godzina", async ({ page }, info) => {
        test.skip(info.project.name === "mobile", "Kasa w kalendarzu na tablecie/desktopie.");
        await visit(page, "/admin/calendar");
        const card = page.locator('[role="button"][aria-label*="płatność"]').filter({ visible: true }).first();
        test.skip((await card.count()) === 0, "Brak wizyt w kalendarzu.");
        await card.click();
        const checkout = page.getByRole("button", { name: "Rozlicz", exact: true });
        test.skip((await checkout.count()) === 0, "Wizyta nie do rozliczenia.");
        await checkout.click();
        const weeks = page.getByRole("radiogroup", { name: "Termin kolejnej wizyty" });
        await expect(weeks).toBeVisible({ timeout: 15_000 });
        const enabled = weeks.locator('[role="radio"]:not([disabled])').filter({ hasText: "tyg." });
        test.skip((await enabled.count()) === 0, "Brak wolnych terminów w kolejnych tygodniach.");
        await enabled.first().click();
        const days = page.getByRole("radiogroup", { name: "Dzień kolejnej wizyty" });
        await expect(days.getByRole("radio")).toHaveCount(7);
        await expect(days.getByRole("radio", { checked: true })).toHaveCount(1);
        await expect(page.getByRole("radiogroup", { name: "Godzina kolejnej wizyty" }).getByRole("radio", { checked: true })).toHaveCount(1);
    });
});

test.describe("Zmiana usług wizyty i kolejna wizyta — Administrator", () => {
    useRole("admin");

    test("„Zmień usługi” w szczegółach wizyty pokazuje nowy koniec i kwotę", async ({ page }, info) => {
        test.skip(info.project.name === "mobile", "Siatka kalendarza na tablecie/desktopie.");
        await visit(page, "/admin/calendar");
        const card = page.locator('[role="button"][aria-label*="płatność"]').filter({ visible: true }).first();
        test.skip((await card.count()) === 0, "Brak wizyt w kalendarzu.");
        await card.click();
        const change = page.getByRole("button", { name: "Zmień usługi" });
        test.skip((await change.count()) === 0, "Wybrana wizyta nie jest potwierdzona/trwająca.");
        await change.click();
        const dialog = page.getByRole("dialog", { name: /^Zmień usługi/ });
        await expect(dialog).toBeVisible();
        const unchecked = dialog.getByRole("checkbox", { checked: false });
        test.skip((await unchecked.count()) === 0, "Brak innych usług do dodania.");
        await unchecked.first().check();
        await expect(dialog.getByTestId("service-change-summary")).toContainText(/Koniec:|Koliduje|niedostępna|nie wykonuje/, { timeout: 10_000 });
        await dialog.getByRole("button", { name: "Anuluj" }).click();
        await expect(page.getByRole("button", { name: "Odwołaj wizytę", exact: true })).toBeVisible();
    });
});
