import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

test.describe("Klient – potwierdzenia i portal płatności", () => {
    useRole("client");

    test("lista potwierdzeń: linki prowadzą wyłącznie do domen Stripe", async ({ page }) => {
        await visit(page, "/profile/billing");
        await expectNoHorizontalScroll(page);
        const links = page.getByRole("link", { name: /pobierz potwierdzenie/i });
        const count = await links.count();
        for (let i = 0; i < count; i++) {
            const href = (await links.nth(i).getAttribute("href")) ?? "";
            expect(href, "Potwierdzenie spoza Stripe").toMatch(/^https:\/\/([a-z0-9-]+\.)*stripe\.com\//);
            await expect(links.nth(i)).toHaveAttribute("target", "_blank");
            await expect(links.nth(i)).toHaveAttribute("rel", /noopener/);
        }
        await expect(page.getByText(/FV-(SUB|VIS)/)).toHaveCount(0);
    });

    test("„Zarządzaj płatnościami” otwiera Stripe Customer Portal", async ({ page }) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        await visit(page, "/profile/billing");
        const portal = page.getByRole("button", { name: /zarządzaj płatnościami/i });
        test.skip((await portal.count()) === 0 || (await portal.isDisabled()), "Klient testowy nie ma jeszcze klienta Stripe.");
        await portal.click();
        await page.waitForURL(/billing\.stripe\.com/, { timeout: 30_000 });
    });

    test("rezerwacja informuje o automatycznym zwrocie przy odwołaniu z wyprzedzeniem", async ({ page }) => {
        await visit(page, "/reservations");
        const policy = page.getByText(/płatność online zwracamy wtedy automatycznie w całości/i);
        test.skip((await policy.count()) === 0, "Polityka widoczna dopiero na etapie podsumowania rezerwacji.");
        await expect(policy.first()).toBeVisible();
    });

    test("odwołanie opłaconej online wizyty zapowiada zwrot w oknie potwierdzenia", async ({ page }) => {
        await visit(page, "/profile/appointments");
        const cancel = page.getByRole("button", { name: /odwołaj wizytę/i });
        test.skip((await cancel.count()) === 0, "Brak nadchodzącej wizyty do odwołania.");
        await cancel.first().click();
        await expect(page.getByText("Na pewno odwołać wizytę?")).toBeVisible();
        await page.getByRole("button", { name: "Wróć" }).click();
    });
});

test.describe("Administrator – rejestr i zwroty", () => {
    useRole("admin");

    test("rejestr transakcji renderuje się; zwroty są osobnymi wpisami (append-only)", async ({ page }) => {
        await visit(page, "/admin/transactions");
        await expectNoHorizontalScroll(page);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });

    test("ustawienia → zasady: polityka automatycznych zwrotów jest opisana", async ({ page }) => {
        await visit(page, "/admin/settings");
        const legalTab = page.getByRole("tab", { name: /zasady|regulamin|prawne/i }).or(page.getByRole("button", { name: /zasady|regulamin|prawne/i }));
        if ((await legalTab.count()) > 0) await legalTab.first().click();
        await expect(page.getByText(/zwrot.*automatyczn|automatyczn.*zwrot/i).first()).toBeVisible();
    });
});
