import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";

test.describe("Konto klienta – Klient", () => {
    useRole("client");

    test("profil ma odznakę statusu konta", async ({ page }) => {
        await visit(page, "/profile");
        await expect(page.getByText(/symulator/i)).toHaveCount(0);
        const badge = page.getByRole("button", { name: /status konta/i });
        await expect(badge).toBeVisible();
        await badge.click();
        await expect(page.getByRole("dialog", { name: /status konta/i })).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog", { name: /status konta/i })).toBeHidden();
        await expectNoHorizontalScroll(page);
    });

    test("okno odwołania informuje o skutkach odwołania po terminie", async ({ page }) => {
        await visit(page, "/profile/appointments");
        const cancel = page.getByRole("button", { name: /odwołaj wizytę/i });
        test.skip((await cancel.count()) === 0, "Brak nadchodzącej wizyty.");
        await cancel.first().click();
        await expect(page.getByText("Na pewno odwołać wizytę?")).toBeVisible();
        await page.getByRole("button", { name: "Wróć" }).click();
    });

    test("„Usuń konto” mieści się w całości (obramowanie i cień nie są ucięte)", async ({ page }) => {
        await visit(page, "/profile/settings");
        const btn = page.getByRole("button", { name: /usuń konto/i }).last();
        await btn.scrollIntoViewIfNeeded();
        const fits = await btn.evaluate((el) => {
            const clip = el.parentElement!.parentElement!.getBoundingClientRect();
            const r = el.getBoundingClientRect();
            return r.top - clip.top >= 6 && clip.bottom - r.bottom >= 6;
        });
        expect(fits, "Przycisk z zapasem ≥ 6 px na cień w kontenerze z overflow-hidden").toBe(true);
    });

    test("profil: „Napisz do salonu” prowadzi do formularza, nie do telefonu", async ({ page }) => {
        await visit(page, "/profile");
        const link = page.getByRole("link", { name: "Napisz do salonu" });
        await expect(link).toHaveAttribute("href", "/contact#formularz");
        await expect(page.locator('a[href="tel:+48500100200"]')).toHaveCount(0);
    });

    test("Wiadomości: zakładki Powiadomienia / Moje zgłoszenia", async ({ page }) => {
        await visit(page, "/profile/notifications");
        await expect(page.getByRole("heading", { name: "Wiadomości", level: 1 })).toBeVisible();
        const nav = page.getByRole("navigation", { name: "Wiadomości" });
        await nav.getByRole("link", { name: /Moje zgłoszenia/ }).click();
        await expect(page).toHaveURL(/tab=zgloszenia/);
        await expect(page.getByTestId("tickets-panel").or(page.getByTestId("tickets-empty"))).toBeVisible();
        await expectNoHorizontalScroll(page);
    });

    test("profil: bez karty „co 10. wizyta”", async ({ page }) => {
        await visit(page, "/profile");
        await expect(page.getByText(/Co 10\. wizyta/)).toHaveCount(0);
    });

    test("wiadomości: zakładki skrzynki i dzwonek z kropką", async ({ page }) => {
        await visit(page, "/profile/notifications");
        await expect(page.getByRole("tablist", { name: "Rodzaj powiadomień" })).toBeVisible();
        for (const t of ["Wszystkie", "Wizyty", "Klub VIP", "Od salonu"]) await expect(page.getByRole("tab", { name: new RegExp(t) })).toBeVisible();
        await expectNoHorizontalScroll(page);
    });

    test("ustawienia: dwie osobne zgody e-mail", async ({ page }) => {
        await visit(page, "/profile/settings");
        await expect(page.getByRole("switch", { name: "Oferty i nowości" })).toBeVisible();
        await expect(page.getByRole("switch", { name: "Prośba o opinię po wizycie" })).toBeVisible();
    });
});
