import { test, expect, visit, useRole, expectNoHorizontalScroll, expectTouchTargets } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

test.describe("Tryb fotela", () => {
    useRole("barber");

    test("pełny ekran bez nawigacji stanowiska, cele dotyku ≥ 56 px, brak poziomego przewijania", async ({ page }, info) => {
        test.skip(!info.project.name.startsWith("tablet"), "Tryb fotela projektowany dla tabletu przy lustrze.");
        await visit(page, "/staff/chair");
        await expect(page.getByTestId("focus-chair")).toBeVisible();
        await expect(page.getByRole("complementary", { name: "Nawigacja stanowiska" })).toHaveCount(0);
        await expect(page.getByRole("navigation", { name: "Stanowisko" })).toHaveCount(0);
        await expectNoHorizontalScroll(page);
        await expectTouchTargets(page, "[data-testid=focus-chair]", 56);
    });

    test("jeden główny przycisk zgodny ze stanem; Spóźniam się obok; przerwa w „Więcej”", async ({ page }) => {
        await visit(page, "/staff/chair");
        const primary = page.getByTestId("focus-primary");
        await expect(primary).toHaveText(/Rozpocznij wizytę|Zakończ i rozlicz|Następny klient|Brak kolejnych wizyt/);
        await expect(page.getByRole("button", { name: "Spóźniam się" })).toBeVisible();
        await page.getByRole("button", { name: "Więcej" }).click();
        await expect(page.getByRole("menuitem", { name: "Pełny ekran" })).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("menuitem", { name: "Pełny ekran" })).toBeHidden();
    });

    test("bez zarobków i metryk dnia", async ({ page }) => {
        await visit(page, "/staff/chair");
        await expect(page.getByText(/zarob|prowizj|obrót|utarg/i)).toHaveCount(0);
    });

    test("krótkie kliknięcie nie wychodzi; przytrzymanie wychodzi do Mój fotel", async ({ page }) => {
        await visit(page, "/staff/chair");
        const exit = page.getByRole("button", { name: /^Wyjdź/ });
        await exit.click();
        await page.waitForTimeout(400);
        await expect(page).toHaveURL(/\/staff\/chair/);

        const box = (await exit.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(1800);
        await page.mouse.up();
        await expect(page).toHaveURL(/\/staff\/my-chair/);
    });

    test("Rozpocznij wizytę → Zakończ i rozlicz (zapis)", async ({ page }, info) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        test.skip(info.project.name !== "tablet-landscape", "Pełny przebieg raz.");
        await visit(page, "/staff/chair");
        const primary = page.getByTestId("focus-primary");
        test.skip((await primary.textContent())?.includes("Rozpocznij") !== true, "Brak wizyty oczekującej.");
        await primary.click();
        await expect(primary).toHaveText(/Zakończ i rozlicz/, { timeout: 20_000 });
        await primary.click();
        const panel = page.getByRole("region", { name: /^Rozliczenie:/ });
        await expect(panel).toBeVisible();
        await panel.getByRole("button", { name: "Brak", exact: true }).click();
        const methods = panel.getByRole("radiogroup", { name: "Forma płatności" });
        if (await methods.count()) await methods.getByRole("radio", { name: "Karta" }).click();
        await panel.getByRole("button", { name: "Rozlicz i zakończ" }).click();
        await expect(page.getByText(/^Rozliczono/)).toBeVisible({ timeout: 20_000 });
        await expect(primary).toHaveText(/Następny klient|Brak kolejnych wizyt/);
    });
});
