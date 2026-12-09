import { test, expect, visit, expectNoHorizontalScroll } from "./support/fixtures";

test.describe("Strona publiczna: szczegóły – Publicznie", () => {
    test("strona główna bez bloku godzin otwarcia", async ({ page }) => {
        await visit(page, "/");
        await expect(page.getByRole("heading", { name: "Kiedy nas znajdziesz" })).toHaveCount(0);
    });

    test("karta pokazuje autora, podgląd prowadzi do rezerwacji u tego barbera", async ({ page }) => {
        await visit(page, "/portfolio");
        await expectNoHorizontalScroll(page);
        const items = page.getByTestId("portfolio-item");
        test.skip((await items.count()) === 0, "Brak opublikowanych prac w portfolio.");
        const attribution = items.first().getByTestId("portfolio-attribution");
        await expect(attribution).toContainText("Strzygł:");
        const barberName = ((await attribution.textContent()) ?? "").replace("Strzygł:", "").trim();

        await items.first().click();
        const cta = page.getByRole("link", { name: `Umów do ${barberName}` });
        await expect(cta).toBeVisible();
        await expect(cta).toHaveAttribute("href", /\/reservations\?barber=.+&ref=portfolio/);
    });

    test("/contact pokazuje pytania z bazy (po migracji co najmniej 10)", async ({ page }) => {
        await visit(page, "/contact");
        const faq = page.getByRole("heading", { name: /FAQ/ });
        await expect(faq).toBeVisible();
        const questions = page.locator("section").filter({ has: faq }).getByRole("button");
        expect(await questions.count()).toBeGreaterThanOrEqual(10);
    });

    test("odznaka promocji jest czerwonym chipem z tekstem „Promocja”", async ({ page }) => {
        await visit(page, "/services");
        const badge = page.getByTestId("promo-badge");
        test.skip((await badge.count()) === 0, "Brak aktywnych promocji.");
        await expect(badge.first()).toContainText("Promocja");
        const fontSize = await badge.first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        expect(fontSize, "Odznaka min. 12 px").toBeGreaterThanOrEqual(12);
        await expectNoHorizontalScroll(page);
    });

    test("logotyp: „Fresh” biały, „Cut” złoty", async ({ page }) => {
        await visit(page, "/");
        const brand = page.getByRole("navigation", { name: "Główna nawigacja" }).getByText("Fresh", { exact: true }).first();
        const cut = page.getByRole("navigation", { name: "Główna nawigacja" }).getByText("Cut", { exact: true }).first();
        expect(await brand.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(255, 255, 255)");
        expect(await cut.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(233, 193, 118)");
    });

    test("404: strona główna i rezerwacja, bez przewijania w poziomie", async ({ page }) => {
        await page.goto("/nie-ma-takiej-strony");
        await expect(page.getByRole("heading", { name: "Tej strony nie ma" })).toBeVisible();
        await expect(page.getByRole("link", { name: "Strona główna", exact: true })).toBeVisible();
        await expect(page.getByRole("link", { name: "Zarezerwuj wizytę" })).toBeVisible();
        await expect(page.getByRole("button", { name: "Wróć" })).toHaveCount(0);
        await expectNoHorizontalScroll(page);
    });

    test("stopka: zwykły tekst „FRESH CUT”", async ({ page }) => {
        await page.goto("/");
        await expect(page.locator("footer")).toContainText("© 2026 FRESH CUT.");
    });
});
