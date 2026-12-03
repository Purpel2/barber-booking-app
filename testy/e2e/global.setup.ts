import { test as setup, expect } from "@playwright/test";
import fs from "node:fs";
import { AUTH_DIR, CREDENTIALS, storageStateFor, type E2ERole } from "./support/env";

const ROLES: E2ERole[] = ["admin", "barber", "client"];

fs.mkdirSync(AUTH_DIR, { recursive: true });

for (const role of ROLES) {
    setup(`logowanie: ${role}`, async ({ page }) => {
        const creds = CREDENTIALS[role];
        const file = storageStateFor(role);
        if (!creds) {
            fs.writeFileSync(file, JSON.stringify({ cookies: [], origins: [] }));
            setup.skip(true, `Brak danych logowania dla roli ${role}.`);
            return;
        }

        await page.goto("/login");
        await page.getByLabel("Adres e-mail").fill(creds.email);
        await page.getByLabel("Hasło", { exact: true }).fill(creds.password);
        await page.getByRole("button", { name: /zaloguj się/i }).click();
        await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
        await page.context().storageState({ path: file });
    });
}
