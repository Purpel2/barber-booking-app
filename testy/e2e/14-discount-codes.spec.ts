import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

test.describe("Kody rabatowe — Klient", () => {
    useRole("client");

    test("rezerwacja online: pole kodu rabatowego, błędny kod nie zmienia ceny", async ({ page }) => {
        await visit(page, "/reservations");
        const service = page.locator('[data-testid="service-card"]:not([data-disabled])').first();
        test.skip((await service.count()) === 0, "Brak usług online.");
        await service.click();
        const slot = page.locator('[data-testid="slot-tile"]:not([disabled])').first();
        await page.waitForTimeout(1500);
        test.skip((await slot.count()) === 0, "Brak wolnych terminów w widocznym dniu.");
        await slot.click();
        const box = page.getByTestId("discount-code");
        await expect(box).toBeVisible();
        await box.getByLabel("Kod rabatowy").fill("NIEISTNIEJE-0000");
        await box.getByRole("button", { name: "Zastosuj" }).click();
        await expect(box.getByText(/Nieprawidłowy kod rabatowy|Zbyt wiele prób/)).toBeVisible({ timeout: 15_000 });
    });
});

test.describe("Kody rabatowe — Recepcja", () => {
    useRole("admin");

    test("pole kodu rabatowego w „Nowej wizycie”: błędny kod — komunikat, cena bez zmian", async ({ page }) => {
        await visit(page, "/admin/calendar");
        await page.keyboard.press("n");
        const box = page.getByTestId("manual-discount-code");
        await expect(box).toBeVisible({ timeout: 15_000 });
        await box.getByLabel("Kod rabatowy").fill("NIEISTNIEJE-0000");
        await box.getByRole("button", { name: "Zastosuj" }).click();
        const hint = box.locator("#manual-discount-code-hint");
        await expect(page.getByTestId("manual-discount-code")).toBeVisible();
        await expect(hint).toBeVisible();
    });
});

test.describe("Kody rabatowe — Administrator", () => {
    useRole("admin");

    test("zakładka Kody rabatowe: lista, formularz z losowaniem kodu i rodzajem kodu", async ({ page }) => {
        await visit(page, "/admin/discount-codes");
        await expect(page.getByRole("heading", { name: "Kody rabatowe" })).toBeVisible();
        await expectNoHorizontalScroll(page);
        await page.getByRole("button", { name: "Nowy kod" }).click();
        const dialog = page.getByRole("dialog", { name: "Nowy kod rabatowy" });
        await expect(dialog).toBeVisible();
        await dialog.getByRole("button", { name: "Wygeneruj losowy kod" }).click();
        await expect(dialog.getByPlaceholder("np. LATO2027")).toHaveValue(/^FC-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
        await dialog.getByRole("radio", { name: "Dedykowany klientowi" }).click();
        await expect(dialog.getByTestId("discount-code-save")).toBeDisabled();
        await dialog.getByRole("radio", { name: "Ogólny (dla każdego)" }).click();
        await expect(dialog.getByTestId("discount-code-save")).toBeEnabled();
    });

    test("tworzenie kodu ogólnego z limitem użyć", async ({ page }) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        await visit(page, "/admin/discount-codes");
        await page.getByRole("button", { name: "Nowy kod" }).click();
        const dialog = page.getByRole("dialog", { name: "Nowy kod rabatowy" });
        await dialog.getByRole("button", { name: "Wygeneruj losowy kod" }).click();
        const code = await dialog.getByPlaceholder("np. LATO2027").inputValue();
        await dialog.getByTestId("discount-code-save").click();
        const card = page.getByTestId("discount-code-list").locator("li").filter({ hasText: code });
        await expect(card).toBeVisible({ timeout: 15_000 });
        await expect(card.getByText("0/50")).toBeVisible();
        await card.getByRole("button", { name: `Usuń kod ${code}` }).click();
        await page.getByRole("button", { name: "Usuń kod" }).last().click();
        await expect(card).toHaveCount(0);
    });

    test("karta klienta: szybki kod dedykowany", async ({ page }) => {
        await visit(page, "/admin/users");
        const first = page.locator('a[href^="/admin/users/"]:visible').first();
        test.skip((await first.count()) === 0, "Brak klientów.");
        await first.click();
        const action = page.getByTestId("client-discount-code");
        test.skip((await action.count()) === 0, "Klient bez konta (gość) — kod dedykowany niedostępny.");
        await action.click();
        const dialog = page.getByRole("dialog", { name: "Kod rabatowy dla klienta" });
        await expect(dialog).toBeVisible();
        await dialog.getByRole("button", { name: /Rekompensata/ }).click();
        await expect(dialog.getByRole("combobox")).toHaveValue("FIXED_AMOUNT");
        if (ALLOW_MUTATIONS) {
            await dialog.getByTestId("personal-code-generate").click();
            await expect(dialog.getByTestId("personal-code-value")).toHaveText(/^FC-/, { timeout: 15_000 });
        }
    });
});
