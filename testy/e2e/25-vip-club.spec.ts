import { test, expect, visit, useRole } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

test.describe("Klub VIP w panelu — Administrator", () => {
    useRole("admin");

    test("pakiety VIP: bez pola „Rabat na kosmetyki”", async ({ page }) => {
        await visit(page, "/admin/membership");
        await page.getByRole("tab", { name: "Ustawienia pakietów" }).click();
        const edit = page.getByRole("button", { name: /edytuj/i }).filter({ visible: true });
        test.skip((await edit.count()) === 0, "Brak pakietów.");
        await edit.first().click();
        await expect(page.getByLabel(/Rabat na kosmetyki/)).toHaveCount(0);
        await expect(page.getByText(/Klient widzi te linie dokładnie tak/)).toBeVisible();
    });

    test("VIP: przy wyczerpanym limicie kierownik wymusza rozliczenie z powodem", async ({ page }, info) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        test.skip(info.project.name === "mobile", "Siatka kalendarza na tablecie/desktopie.");
        await visit(page, "/admin/calendar");
        const cards = page.locator('[role="button"][aria-label*="VIP"]').filter({ visible: true });
        test.skip((await cards.count()) === 0, "Brak wizyt klientów VIP w widoku.");
        await cards.first().click();
        const panel = page.getByTestId("vip-benefit-panel");
        await expect(panel).toBeVisible({ timeout: 15_000 });
        const force = panel.getByRole("button", { name: "Wymuś rozliczenie ponad limit" });
        test.skip((await force.count()) === 0, "Klient ma jeszcze limit albo brak uprawnienia.");
        await force.click();
        const form = panel.getByTestId("vip-over-limit-form");
        await expect(form.getByRole("button", { name: "Rozlicz ponad limit" })).toBeDisabled();
        await form.getByLabel(/Powód/).fill("E2E: decyzja właściciela");
        await form.getByRole("button", { name: "Rozlicz ponad limit" }).click();
        await expect(panel.getByText(/Rozliczona z pakietu/)).toBeVisible({ timeout: 15_000 });
        await panel.getByRole("button", { name: "Cofnij" }).click();
    });
});
