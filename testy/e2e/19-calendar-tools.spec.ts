import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

test.describe("Kalendarz: narzędzia — Administrator", () => {
    useRole("admin");

    test("miesiąc bez przełącznika kolorowania", async ({ page }) => {
        await visit(page, "/admin/calendar");
        const views = page.getByRole("group", { name: "Widok kalendarza" });
        test.skip(!(await views.isVisible()), "Agenda mobilna.");
        await views.getByRole("button", { name: "Miesiąc", exact: true }).click();
        await expect(page.getByRole("group", { name: "Kolorowanie" })).toHaveCount(0);
        await views.getByRole("button", { name: "Tydzień", exact: true }).click();
        await expect(page.getByRole("group", { name: "Kolorowanie" })).toBeVisible();
    });

    test("blokada ma tryby Jednorazowo / Zakres dni / Co tydzień", async ({ page }) => {
        await visit(page, "/admin/calendar");
        const open = page.getByRole("button", { name: /zablokuj termin/i }).filter({ visible: true }).first();
        test.skip((await open.count()) === 0, "Brak przycisku blokady w tym układzie.");
        await open.click();
        const group = page.getByRole("radiogroup", { name: "Rodzaj blokady" });
        await expect(group).toBeVisible();
        await group.getByRole("radio", { name: "Co tydzień" }).click();
        await page.getByRole("group", { name: "Dni tygodnia" }).getByRole("button", { name: "Pon" }).click();
        await expect(page.getByText(/Co tydzień: Pon/)).toBeVisible();
        await page.keyboard.press("Escape");
    });

    test("nowa blokada jest widoczna w siatce dnia", async ({ page }, info) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        test.skip(info.project.name === "mobile", "Na telefonie kalendarz pokazuje agendę (bez siatki).");
        await visit(page, "/admin/calendar");
        const title = `E2E blokada ${Date.now()}`;
        await page.getByRole("button", { name: /Zablokuj termin/ }).filter({ visible: true }).first().click();
        await page.getByPlaceholder("np. Szkolenie personelu, Awaria fotela, Remont").fill(title);
        await page.getByRole("button", { name: "Utwórz Blokadę" }).click();
        const block = page.getByTestId("calendar-block").filter({ hasText: title });
        await expect(block.first()).toBeVisible({ timeout: 15_000 });
        await expect(block.first()).toHaveAttribute("aria-label", new RegExp(`^Blokada: ${title}`));
        await expectNoHorizontalScroll(page);
    });

    test("kalendarz: jeden zestaw Walk-in / Nowa wizyta, nagłówek barberów przyklejony", async ({ page }, info) => {
        await visit(page, "/admin/calendar");
        await expect(page.getByRole("button", { name: "Dodaj wizytę" })).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Nowa wizyta" }).filter({ visible: true })).toHaveCount(1);
        test.skip(info.project.name === "mobile", "Siatka barberów na tablecie/desktopie.");
        const scroller = page.getByTestId("calendar-scroll").filter({ visible: true }).first();
        test.skip((await scroller.count()) === 0, "Brak siatki dnia.");
        const header = scroller.locator(".sticky.top-0").first();
        const before = await header.boundingBox();
        await scroller.evaluate((el) => el.scrollBy(0, 600));
        const after = await header.boundingBox();
        expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0)), "Nagłówek zostaje na miejscu").toBeLessThan(4);
    });

    test("kalendarz: legenda niebieska dla potwierdzonych, znacznik nierozliczonej, ciemny pasek przewijania", async ({ page }) => {
        await visit(page, "/admin/calendar");
        const legend = page.getByTestId("calendar-legend");
        await expect(legend).toBeVisible();
        await expect(legend.getByText("Potwierdzona / w trakcie")).toBeVisible();
        await expect(legend.locator(".bg-info").first()).toBeVisible();
        await expect(legend.getByText("Nierozliczona (po czasie)")).toBeVisible();
        await expect(page.getByTestId("calendar-scroll")).toHaveClass(/custom-scrollbar/);
        await expectNoHorizontalScroll(page);
    });

    test("szukajka kalendarza: imię, telefon lub e-mail — lista wizyt, klik otwiera kartę z linkiem do profilu", async ({ page }) => {
        await visit(page, "/admin/calendar");
        const input = page.getByTestId("calendar-search-input");
        await input.fill("ab");
        await input.press("Enter");
        await expect(page.getByText(/co najmniej 3 znaki/)).toBeVisible();

        await input.fill("@gmail");
        await input.press("Enter");
        const results = page.getByTestId("calendar-search-results");
        await expect(results).toBeVisible({ timeout: 15_000 });
        const hit = results.getByTestId("calendar-search-hit").first();
        test.skip((await hit.count()) === 0, "Brak wizyt klientów z e-mailem w ostatnich 30 dniach i przyszłości.");
        await hit.click();
        const link = page.getByTestId("appointment-client-name-link");
        await expect(link).toBeVisible({ timeout: 15_000 });
        await expect(link).toHaveAttribute("href", /\/admin\/users\//);
    });

    test("blokada czasu: „Inne” wymaga własnego powodu", async ({ page }) => {
        await visit(page, "/admin/calendar");
        await page.keyboard.press("b");
        const picker = page.getByTestId("reason-block");
        await expect(picker).toBeVisible();
        await picker.getByRole("radio", { name: "Inne" }).click();
        const dialog = page.getByRole("dialog").filter({ has: picker });
        const submit = dialog.locator('button[type="submit"]');
        await expect(submit).toBeDisabled();
        await page.locator("#reason-block-custom").fill("Serwis fotela");
        await expect(submit).toBeEnabled();
    });
});
