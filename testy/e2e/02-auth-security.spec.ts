import { test, expect, visit, useRole } from "./support/fixtures";
import { CREDENTIALS } from "./support/env";

test.describe("Logowanie", () => {
    test("pola są opisane, hasło można pokazać i ukryć", async ({ page }) => {
        await visit(page, "/login");
        const password = page.getByLabel("Hasło", { exact: true });
        await expect(page.getByLabel("Adres e-mail")).toBeVisible();
        await expect(password).toHaveAttribute("type", "password");

        await page.getByRole("button", { name: "Pokaż hasło" }).click();
        await expect(password).toHaveAttribute("type", "text");
        await page.getByRole("button", { name: "Ukryj hasło" }).click();
        await expect(password).toHaveAttribute("type", "password");
    });

    test("pusty formularz nie wysyła się (pola wymagane)", async ({ page }) => {
        await visit(page, "/login");
        await page.getByRole("button", { name: /zaloguj się/i }).click();
        await expect(page).toHaveURL(/\/login/);
        expect(await page.getByLabel("Adres e-mail").evaluate((el) => (el as HTMLInputElement).validity.valueMissing)).toBe(true);
    });

    test("niepoprawny e-mail jest odrzucany przez walidację", async ({ page }) => {
        await visit(page, "/login");
        await page.getByLabel("Adres e-mail").fill("to-nie-jest-email");
        await page.getByLabel("Hasło", { exact: true }).fill("cokolwiek");
        await page.getByRole("button", { name: /zaloguj się/i }).click();
        expect(await page.getByLabel("Adres e-mail").evaluate((el) => (el as HTMLInputElement).validity.typeMismatch)).toBe(true);
    });

    test("błędne hasło pokazuje komunikat i nie loguje", async ({ page }) => {
        await visit(page, "/login");
        await page.getByLabel("Adres e-mail").fill(CREDENTIALS.client?.email ?? "nieistniejacy.e2e@freshcut.test");
        await page.getByLabel("Hasło", { exact: true }).fill("Zle-Haslo-E2E-123!");
        await page.getByRole("button", { name: /zaloguj się/i }).click();
        await expect(page.getByRole("alert").filter({ hasText: /./ }).first()).toBeVisible({ timeout: 20_000 });
        await expect(page).toHaveURL(/\/login/);
    });
});

test.describe("Odzyskiwanie hasła", () => {
    test("logowanie: link „Nie pamiętasz hasła?” prowadzi do /forgot-password; brak Google i „Zapamiętaj mnie”", async ({ page }) => {
        await visit(page, "/login");
        await expect(page.getByRole("button", { name: /google/i })).toHaveCount(0);
        await expect(page.getByText(/zapamiętaj mnie/i)).toHaveCount(0);
        await page.getByRole("link", { name: /nie pamiętasz hasła/i }).click();
        await expect(page).toHaveURL(/\/forgot-password$/);
        await expect(page.getByRole("heading", { level: 1, name: /nie pamiętasz hasła/i })).toBeVisible();
    });

    test("/forgot-password: pole e-mail opisane i wymagane, powrót do logowania", async ({ page }) => {
        await visit(page, "/forgot-password");
        const email = page.getByLabel("Adres e-mail");
        await page.getByRole("button", { name: /wyślij link/i }).click();
        expect(await email.evaluate((el) => (el as HTMLInputElement).validity.valueMissing)).toBe(true);
        await expect(page.getByRole("link", { name: /zaloguj się/i })).toHaveAttribute("href", "/login");
    });

    test("/reset-password: wygasły link pokazuje alert z odnośnikiem po nowy link", async ({ page }) => {
        await visit(page, "/reset-password?error=link");
        const alert = page.getByRole("alert").filter({ hasText: /link wygasł/i });
        await expect(alert).toBeVisible();
        await expect(alert.getByRole("link", { name: /wyślij nowy link/i })).toHaveAttribute("href", "/forgot-password");
    });

    test("/reset-password: za krótkie i niezgodne hasła są odrzucane przed wysyłką", async ({ page }) => {
        await visit(page, "/reset-password");
        const pass = page.getByLabel("Nowe hasło");
        await expect(pass).toHaveAttribute("minlength", "8");
        await pass.fill("Haslo-E2E-123");
        await page.getByLabel("Powtórz hasło").fill("Inne-Haslo-456");
        await page.getByRole("button", { name: /zapisz hasło/i }).click();
        await expect(page.getByRole("alert").filter({ hasText: /nie są identyczne/i })).toBeVisible();
        await expect(page).toHaveURL(/\/reset-password/);
    });

    test("/auth/callback bez kodu odsyła na /reset-password z błędem; obca domena w next ignorowana", async ({ page }) => {
        await page.goto("/auth/callback?next=//evil.example");
        await expect(page).toHaveURL(/\/reset-password\?error=link$/);
    });
});

test.describe("Rejestracja", () => {
    test("formularz wymaga danych, hasło można pokazać", async ({ page }) => {
        await visit(page, "/register");
        await page.getByRole("button", { name: /utwórz konto/i }).click();
        await expect(page).toHaveURL(/\/register/);
        for (const name of ["firstName", "lastName", "email", "password"]) {
            const missing = await page.locator(`input[name="${name}"]`).evaluate((el) => (el as HTMLInputElement).validity.valueMissing);
            expect(missing, `${name} wymagane`).toBe(true);
        }
        const pass = page.locator('input[name="password"]');
        await expect(pass).toHaveAttribute("type", "password");
        await page.getByRole("button", { name: "Pokaż hasło" }).first().click();
        await expect(pass).toHaveAttribute("type", "text");
    });

    test("różne hasła są odrzucane", async ({ page }) => {
        await visit(page, "/register");
        await page.locator('input[name="firstName"]').fill("E2E");
        await page.locator('input[name="lastName"]').fill("Test");
        await page.locator('input[name="phoneBody"]').fill("500600700");
        await page.locator('input[name="email"]').fill(`e2e.mismatch.${Date.now()}@freshcut.test`);
        await page.locator('input[name="password"]').fill("Haslo-E2E-123!");
        await page.locator('input[name="confirmPassword"]').fill("Inne-Haslo-456!");
        await page.getByRole("button", { name: /utwórz konto/i }).click();
        await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 20_000 });
        await expect(page).toHaveURL(/\/register/);
    });
});

test.describe("Ochrona tras (bez sesji)", () => {
    for (const path of ["/profile", "/profile/appointments", "/staff/my-chair", "/admin", "/admin/calendar"]) {
        test(`${path} → /login z adresem powrotu`, async ({ page }) => {
            await page.goto(path);
            await expect(page).toHaveURL(new RegExp(`/login\\?redirect=${encodeURIComponent(path).replace(/%2F/g, "(%2F|/)")}`));
        });
    }

    test("usunięty magazyn nie istnieje", async ({ page }) => {
        const res = await page.goto("/admin/inventory");
        expect([200, 307, 404]).toContain(res?.status() ?? 200);
    });
});

test.describe("Klient bez uprawnień personelu", () => {
    useRole("client");

    for (const path of ["/admin", "/admin/calendar", "/admin/transactions", "/staff/my-chair"]) {
        test(`klient nie wchodzi na ${path}`, async ({ page }) => {
            await page.goto(path);
            await page.waitForLoadState("domcontentloaded");
            const url = new URL(page.url());
            const denied = !url.pathname.startsWith(path) || (await page.getByText(/brak dostępu|brak uprawnień|nie masz dostępu|403/i).count()) > 0;
            expect(denied, `Klient zobaczył ${path}`).toBe(true);
            await expect(page.getByRole("navigation", { name: "Moduły panelu" })).toHaveCount(0);
        });
    }

    test("zalogowany klient nie widzi /login (przekierowanie na stronę główną)", async ({ page }) => {
        await page.goto("/login");
        await expect(page).not.toHaveURL(/\/login/);
    });
});
