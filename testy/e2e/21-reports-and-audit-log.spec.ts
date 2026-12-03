import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";

test.describe("Raporty i dziennik zdarzeń — Administrator", () => {
    useRole("admin");

    test("dziennik zdarzeń pokazuje nazwy obiektów", async ({ page }) => {
        await visit(page, "/admin/audit");
        await expect(page.getByText(/^Konto #[0-9a-z]{8}$/)).toHaveCount(0);
    });

    test("raporty pokazują przychód wg kategorii i mapę obłożenia", async ({ page }) => {
        await visit(page, "/admin/reports?tab=analytics");
        await expect(page.getByRole("heading", { name: /przychód wg kategorii/i })).toBeVisible({ timeout: 20_000 });
        await expect(page.getByRole("heading", { name: /obłożenie foteli/i })).toBeVisible();
        await expectNoHorizontalScroll(page);
    });

    test("wskaźnik KPI mówi, do czego porównuje", async ({ page }) => {
        await visit(page, "/admin");
        await expect(page.getByText(/^vs (wczoraj|cały|poprzedni)/).first()).toBeVisible();
    });

    test("chipy kategorii w dzienniku zdarzeń filtrują listę", async ({ page }) => {
        await visit(page, "/admin/audit");
        const nav = page.getByRole("navigation", { name: "Kategorie zdarzeń" });
        await expect(nav.getByRole("button", { name: "Wszystko" })).toHaveAttribute("aria-pressed", "true");
        await nav.getByRole("button", { name: "Finanse i kasa" }).click();
        await expect(nav.getByRole("button", { name: "Finanse i kasa" })).toHaveAttribute("aria-pressed", "true");
        await expectNoHorizontalScroll(page);
    });

    test("raport obrotów ma sekcję napiwków personelu", async ({ page }) => {
        await visit(page, "/admin/reports");
        await expect(page.getByRole("heading", { name: "Napiwki personelu" })).toBeVisible();
        await expectNoHorizontalScroll(page);
    });
});
