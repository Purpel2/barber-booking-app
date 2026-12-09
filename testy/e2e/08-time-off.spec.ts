import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

const futureDay = (offset: number) => {
    const d = new Date(Date.now() + offset * 86_400_000);
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
};

test.describe("Barber – wniosek urlopowy", () => {
    useRole("barber");

    test("grafik pokazuje formularz wniosku i historię", async ({ page }) => {
        await visit(page, "/staff/schedule");
        await expectNoHorizontalScroll(page);
        await expect(page.getByRole("heading", { name: "Wniosek urlopowy" })).toBeVisible();
        await expect(page.getByText(/moje wnioski/i)).toBeVisible();
        await expect(page.getByRole("button", { name: "Wyślij wniosek" })).toBeDisabled();
    });

    test("wysłanie i wycofanie wniosku", async ({ page }) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        await visit(page, "/staff/schedule");
        const start = futureDay(300 + Math.floor(Math.random() * 40));
        await page.getByLabel("Od").fill(start);
        await page.getByLabel("Do", { exact: true }).fill(start);
        await page.getByLabel(/powód/i).fill("E2E – test wniosku");
        await page.getByRole("button", { name: "Wyślij wniosek" }).click();
        const row = page.getByRole("listitem").filter({ hasText: "E2E – test wniosku" }).first();
        await expect(row.getByText("Oczekuje")).toBeVisible({ timeout: 20_000 });
        await row.getByRole("button", { name: /wycofaj/i }).click();
        await expect(row.getByText("Wycofany")).toBeVisible({ timeout: 20_000 });
    });
});

test.describe("Administrator – akceptacja urlopów", () => {
    useRole("admin");

    test("zakładka „Wnioski urlopowe” otwiera się z linku powiadomienia", async ({ page }) => {
        await visit(page, "/admin/staff?tab=timeoff");
        await expectNoHorizontalScroll(page);
        await expect(page.getByRole("tab", { name: /wnioski urlopowe/i })).toHaveAttribute("aria-selected", "true");
        await expect(page.getByText(/do rozpatrzenia/i)).toBeVisible();
    });

    test("akceptacja pokazuje kolizje przed zapisem; „Anuluj” niczego nie zmienia", async ({ page }) => {
        await visit(page, "/admin/staff?tab=timeoff");
        const review = page.getByRole("button", { name: /sprawdź i zaakceptuj/i });
        test.skip((await review.count()) === 0, "Brak oczekujących wniosków.");
        await review.first().click();
        const dialog = page.getByRole("dialog", { name: /akceptacja urlopu/i });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByText(/brak wizyt w tym okresie|koliduje z urlopem/i)).toBeVisible({ timeout: 20_000 });
        await dialog.getByRole("button", { name: "Anuluj" }).click();
        await expect(dialog).toBeHidden();
        await expect(review.first()).toBeVisible();
    });

    test("odrzucenie wymaga powodu", async ({ page }) => {
        await visit(page, "/admin/staff?tab=timeoff");
        const reject = page.getByRole("button", { name: /^odrzuć$/i });
        test.skip((await reject.count()) === 0, "Brak oczekujących wniosków.");
        await reject.first().click();
        const dialog = page.getByRole("dialog", { name: /odrzucenie wniosku/i });
        await expect(dialog.getByRole("button", { name: "Odrzuć wniosek" })).toBeDisabled();
        await dialog.getByRole("button", { name: "Anuluj" }).click();
    });
});
