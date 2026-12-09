import { test, expect, visit, expectNoHorizontalScroll, isMobileProject, expectTouchTargets } from "./support/fixtures";

const PUBLIC_PAGES = [
    { path: "/", heading: /./ },
    { path: "/services", heading: /./ },
    { path: "/barbers", heading: /./ },
    { path: "/portfolio", heading: /./ },
    { path: "/reviews", heading: /./ },
    { path: "/contact", heading: /./ },
    { path: "/membership", heading: /./ },
] as const;

test.describe("Strona publiczna", () => {
    for (const p of PUBLIC_PAGES) {
        test(`renderuje ${p.path} bez błędów i bez poziomego przewijania`, async ({ page }) => {
            await visit(page, p.path);
            await expect(page.locator("h1").first()).toBeVisible();
            await expectNoHorizontalScroll(page);
        });
    }

    test("brak sklepu z kosmetykami i koszyka w całym serwisie", async ({ page }) => {
        for (const p of PUBLIC_PAGES) {
            await visit(page, p.path);
            await expect(page.getByRole("link", { name: /koszyk|sklep|kup teraz|dodaj do koszyka/i })).toHaveCount(0);
            await expect(page.getByRole("button", { name: /koszyk|dodaj do koszyka|kup teraz/i })).toHaveCount(0);
            await expect(page.locator('a[href*="/shop"], a[href*="/cart"], a[href*="/sklep"], a[href*="/koszyk"]')).toHaveCount(0);
        }
        for (const path of ["/shop", "/cart", "/sklep", "/koszyk", "/products"]) {
            const res = await page.goto(path);
            expect(res?.status(), `${path} nie istnieje`).toBe(404);
        }
    });

    test("Klub VIP: zniżka na kosmetyki wyłącznie informacyjnie (płatność i odbiór w salonie)", async ({ page }) => {
        await visit(page, "/membership");
        const mentions = await page.getByText(/(rabat|zniżk)[^.]*kosmetyk|kosmetyk[^.]*(rabat|zniżk)/i).allInnerTexts();
        for (const text of mentions) expect(text, "Zniżka na kosmetyki bez dopisku o salonie").toMatch(/płatność i odbiór w salonie|w salonie/i);
        await expect(page.getByRole("button", { name: /koszyk/i })).toHaveCount(0);
    });

    test("nawigacja główna prowadzi do każdej podstrony", async ({ page }, info) => {
        await visit(page, "/");
        const links = [
            { name: /usługi/i, url: /\/services/ },
            { name: /barberzy/i, url: /\/barbers/ },
            { name: /portfolio/i, url: /\/portfolio/ },
            { name: /klub|vip|członkost/i, url: /\/membership/ },
            { name: /kontakt/i, url: /\/contact/ },
        ];
        for (const l of links) {
            if (isMobileProject(info) || info.project.name.startsWith("tablet")) {
                await page.getByRole("button", { name: "Otwórz menu" }).click();
                await page.locator("#mobile-menu").getByRole("link", { name: l.name }).first().click();
            } else {
                await page.getByRole("navigation", { name: "Główna nawigacja" }).getByRole("link", { name: l.name }).first().click();
            }
            await expect(page).toHaveURL(l.url);
            await expectNoHorizontalScroll(page);
        }
    });

    test("menu mobilne: otwiera się, zamyka przyciskiem, Esc i kliknięciem w tło", async ({ page }, info) => {
        test.skip(info.project.name === "desktop", "Menu mobilne istnieje poniżej 1280 px.");
        await visit(page, "/");
        const toggle = page.getByRole("button", { name: "Otwórz menu" });
        await expect(toggle).toHaveAttribute("aria-expanded", "false");

        await toggle.click();
        await expect(page.locator("#mobile-menu")).toBeVisible();
        await expect(page.locator('button[aria-controls="mobile-menu"]')).toHaveAttribute("aria-expanded", "true");
        await page.locator("#mobile-menu").getByRole("button", { name: "Zamknij menu" }).click();
        await expect(page.locator("#mobile-menu")).toBeHidden();

        await page.getByRole("button", { name: "Otwórz menu" }).click();
        await page.keyboard.press("Escape");
        await expect(page.locator("#mobile-menu")).toBeHidden();

        await page.getByRole("button", { name: "Otwórz menu" }).click();
        await page.mouse.click(10, (page.viewportSize()?.height ?? 800) - 10);
        await expect(page.locator("#mobile-menu")).toBeHidden();
    });

    test("przycisk „Umów wizytę” prowadzi do rezerwacji", async ({ page }, info) => {
        await visit(page, "/");
        if (info.project.name !== "desktop") await page.getByRole("button", { name: "Otwórz menu" }).click();
        await page.getByRole("link", { name: /umów wizytę/i }).filter({ visible: true }).first().click();
        await expect(page).toHaveURL(/\/reservations|\/login/);
    });

    test("portfolio: podgląd zdjęcia otwiera się z klawiatury i zamyka Esc / przyciskiem / tłem", async ({ page }) => {
        await visit(page, "/portfolio");
        const items = page.getByTestId("portfolio-item");
        test.skip((await items.count()) === 0, "Brak zdjęć w portfolio (dodaj w CMS).");

        await items.first().focus();
        await page.keyboard.press("Enter");
        const dialog = page.getByRole("dialog", { name: "Podgląd zdjęcia z portfolio" });
        await expect(dialog).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();

        await items.first().click();
        await expect(dialog).toBeVisible();
        await dialog.getByRole("button", { name: "Zamknij" }).first().click();
        await expect(dialog).toBeHidden();

        await items.first().click();
        await expect(dialog).toBeVisible();
        await page.mouse.click(5, 5);
        await expect(dialog).toBeHidden();
    });

    test("kontakt: FAQ rozwija się i zwija, formularz wymaga pól", async ({ page }) => {
        await visit(page, "/contact");
        const faq = page.locator("button[aria-expanded]").filter({ hasText: /\?/ }).first();
        if (await faq.count()) {
            const before = await faq.getAttribute("aria-expanded");
            await faq.click();
            await expect(faq).not.toHaveAttribute("aria-expanded", before ?? "false");
            await faq.click();
            await expect(faq).toHaveAttribute("aria-expanded", before ?? "false");
        }
        await page.locator("#contact-name").fill("");
        await page.locator("#contact-email").fill("");
        await page.locator("form").filter({ has: page.locator("#contact-email") }).getByRole("button", { name: /wyślij/i }).click();
        for (const id of ["#contact-name", "#contact-email"]) {
            expect(await page.locator(id).evaluate((el) => (el as HTMLInputElement).validity.valueMissing), `${id} wymagane`).toBe(true);
        }
    });

    test("cele dotykowe na urządzeniach dotykowych", async ({ page }, info) => {
        test.skip(info.project.name === "desktop", "Sprawdzane na dotyku.");
        await visit(page, "/");
        await expectTouchTargets(page, "nav[aria-label='Główna nawigacja']");
    });
});
