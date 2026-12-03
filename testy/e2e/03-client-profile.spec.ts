import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

useRole("client");

const SECTIONS = [
    { label: /mój profil/i, path: "/profile" },
    { label: /moje wizyty/i, path: "/profile/appointments" },
    { label: /powiadomienia/i, path: "/profile/notifications" },
    { label: /subskrypcje i rozliczenia/i, path: "/profile/billing" },
    { label: /ustawienia konta/i, path: "/profile/settings" },
];

test.describe("Panel klienta", () => {
    for (const s of SECTIONS) {
        test(`sekcja ${s.path} renderuje się bez poziomego przewijania`, async ({ page }) => {
            await visit(page, s.path);
            await expect(page).toHaveURL(new RegExp(`${s.path}$`));
            await expectNoHorizontalScroll(page);
        });
    }

    test("nawigacja panelu przechodzi między sekcjami (boczna ≥ lg, dolny pasek na telefonie)", async ({ page }) => {
        await visit(page, "/profile");
        const desktopNav = page.getByRole("navigation", { name: "Panel klienta" });
        if (await desktopNav.isVisible()) {
            for (const s of SECTIONS.slice(1)) {
                await desktopNav.getByRole("link", { name: s.label }).click();
                await expect(page).toHaveURL(new RegExp(`${s.path}$`));
            }
            return;
        }
        const bottom = page.getByRole("navigation", { name: "Nawigacja konta" });
        for (const [label, path] of [
            [/^wizyty$/i, "/profile/appointments"],
            [/wiadomości/i, "/profile/notifications"],
            [/^ustawienia$/i, "/profile/settings"],
            [/^profil$/i, "/profile"],
        ] as const) {
            await bottom.getByRole("link", { name: label }).click();
            await expect(page).toHaveURL(new RegExp(`${path}$`));
        }
        await expect(bottom.getByRole("link", { name: "Umów wizytę" })).toHaveAttribute("href", "/reservations");
    });

    test("nagłówek panelu nie chowa się pod paskiem nawigacji przy przewijaniu", async ({ page }) => {
        await visit(page, "/profile/appointments");
        const header = page.getByRole("navigation", { name: "Główna nawigacja" });
        await page.mouse.wheel(0, 2000);
        await expect(header).toBeInViewport();
    });

    test("ustawienia powiadomień: Esc, przycisk i tło zamykają okno", async ({ page }) => {
        await visit(page, "/profile/notifications");
        const open = page.getByRole("button", { name: /ustawienia powiadomień/i }).first();
        const dialog = page.getByRole("dialog", { name: /ustawienia powiadomień/i });

        await open.click();
        await expect(dialog).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();

        await open.click();
        await dialog.getByRole("button", { name: "Zamknij" }).click();
        await expect(dialog).toBeHidden();

        await open.click();
        await expect(dialog).toBeVisible();
        await page.mouse.click(4, 4);
        await expect(dialog).toBeHidden();
    });

    test("rozliczenia: bez fikcyjnych faktur, formularza karty i ręcznego odnawiania", async ({ page }) => {
        await visit(page, "/profile/billing");
        const empty = page.getByText("Potwierdzenia płatności ze Stripe będą dostępne po zrealizowaniu pierwszej transakcji");
        const documents = page.getByText(/pobierz potwierdzenie|opłacono w salonie|potwierdzenie w przygotowaniu/i).first();
        await expect(empty.or(documents)).toBeVisible();
        await expect(page.getByText(/FV-(SUB|VIS)/)).toHaveCount(0);
        await expect(page.getByRole("button", { name: /odnów ręcznie|opłać kolejny miesiąc/i })).toHaveCount(0);
        await expect(page.locator('input[autocomplete="cc-number"], input[name*="card" i]')).toHaveCount(0);
    });

    test("odwołanie wizyty wymaga potwierdzenia; „Wróć” niczego nie zmienia", async ({ page }) => {
        await visit(page, "/profile/appointments");
        const cancel = page.getByRole("button", { name: /odwołaj wizytę/i }).first();
        test.skip((await cancel.count()) === 0, "Klient testowy nie ma nadchodzącej wizyty do odwołania.");

        await cancel.click();
        await expect(page.getByText("Na pewno odwołać wizytę?")).toBeVisible();
        await page.getByRole("button", { name: "Wróć" }).click();
        await expect(page.getByText("Na pewno odwołać wizytę?")).toBeHidden();
        await expect(page.getByRole("button", { name: /odwołaj wizytę/i }).first()).toBeVisible();
    });

    test("odwołanie wizyty po potwierdzeniu znika z nadchodzących", async ({ page }) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        await visit(page, "/profile/appointments");
        const buttons = page.getByRole("button", { name: /odwołaj wizytę/i });
        const before = await buttons.count();
        test.skip(before === 0, "Brak nadchodzącej wizyty do odwołania.");

        await buttons.first().click();
        await page.getByRole("button", { name: "Tak, odwołaj" }).click();
        await expect(buttons).toHaveCount(before - 1, { timeout: 20_000 });
    });
});
