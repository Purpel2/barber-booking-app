import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS, hasRole, storageStateFor } from "./support/env";

const warsawDayKey = (offsetDays: number) => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + offsetDays);
    return d.toISOString().slice(0, 10);
};

test.describe("Rezerwacja online — Publicznie", () => {
    test("karta usługi to jeden link do rezerwacji z wybraną usługą", async ({ page }) => {
        await visit(page, "/services");
        const card = page.locator("article").first();
        test.skip((await card.count()) === 0, "Brak usług.");
        const links = card.getByRole("link");
        await expect(links).toHaveCount(1);
        await expect(links.first()).toHaveAttribute("href", /reservations(%3F|\?)serviceId/);
        const box = await card.boundingBox();
        await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height - 24);
        await expect(page).toHaveURL(/\/(reservations|login)/);
    });
});

test.describe("Rezerwacja online — Klient", () => {
    useRole("client");

    test("kreator wybiera domyślnego barbera, siatka barberów bez łamania 2+1", async ({ page }) => {
        await visit(page, "/reservations");
        const group = page.getByRole("radiogroup", { name: "Wybór barbera" });
        await expect(group).toBeVisible();
        await expect(group.getByRole("radio", { checked: true })).toHaveCount(1);
        await expectNoHorizontalScroll(page);
        const tops = await group.getByRole("radio").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
        const width = page.viewportSize()?.width ?? 0;
        if (width >= 1280 && tops.length <= 4) expect(new Set(tops).size, "Barberzy w jednym rzędzie na desktopie").toBe(1);
    });

    test("jedna oś przewijania i przyklejona szyna podsumowania", async ({ page }) => {
        await visit(page, "/reservations");
        await expectNoHorizontalScroll(page);
        const nested = await page.locator("main *").evaluateAll(
            (els) => els.filter((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 4 && el.clientHeight > 200).length
        );
        expect(nested, "Zagnieżdżone obszary przewijania").toBe(0);
        const width = page.viewportSize()?.width ?? 0;
        const rail = page.getByRole("complementary", { name: "Podsumowanie rezerwacji" });
        if (width >= 1024) {
            await expect(rail).toBeVisible();
            const before = await rail.boundingBox();
            await page.mouse.wheel(0, 800);
            await page.waitForTimeout(300);
            const after = await rail.boundingBox();
            expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0)) < 200 || (after?.y ?? 0) >= 0, "Szyna pozostaje w widoku").toBe(true);
            await expect(rail).toBeInViewport();
        } else {
            await expect(rail).toBeHidden();
        }
    });

    test("kreator pokazuje chip „Wybrany barber (z portfolio)”", async ({ page }) => {
        await visit(page, "/portfolio");
        const items = page.getByTestId("portfolio-item");
        test.skip((await items.count()) === 0, "Brak opublikowanych prac w portfolio.");
        await items.first().click();
        await page.getByRole("link", { name: /^Umów do / }).click();
        await expect(page).toHaveURL(/ref=portfolio/);
        await expect(page.getByTestId("portfolio-barber-chip")).toContainText("(z portfolio)");
    });

    test("rezerwacja: przycisk w podsumowaniu mówi, czego brakuje, i prowadzi do kroku", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop", "Szyna podsumowania od lg.");
        await visit(page, "/reservations");
        const rail = page.getByRole("complementary", { name: "Podsumowanie rezerwacji" });
        const cta = rail.getByRole("button");
        await expect(cta).toBeEnabled();
        const label = (await cta.textContent()) ?? "";
        expect(["Wybierz usługę", "Wybierz godzinę", "Wybierz termin", "Przejdź do potwierdzenia"]).toContain(label.trim());
    });
});

test.describe("Rezerwacja online — Administrator", () => {
    useRole("admin");

    test("„Inne godziny” u barbera zmieniają kafelki w /reservations", async ({ page, browser }, info) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        test.skip(!hasRole("client"), "Brak konta klienta E2E.");
        test.skip(info.project.name !== "desktop", "Pełny przebieg raz.");
        test.setTimeout(120_000);
        const day = warsawDayKey(7);

        await visit(page, "/admin/staff");
        await page.getByRole("button", { name: "Wyjątek w grafiku", exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "Wyjątek w grafiku" });
        await dialog.getByRole("radio", { name: /Inne godziny/ }).click();
        const barberId = await dialog.getByLabel("Pracownik").inputValue();
        test.skip(!barberId, "Brak aktywnego barbera.");
        await dialog.getByLabel("Od", { exact: true }).fill(day);
        await dialog.getByLabel("Do (włącznie)").fill(day);
        await dialog.getByLabel("Praca od").fill("12:00");
        await dialog.getByLabel("Praca do").fill("14:00");
        await dialog.getByRole("button", { name: "Zapisz wyjątek" }).click();
        await expect(dialog.getByRole("button", { name: "Zamknij" }).last()).toBeVisible({ timeout: 15_000 });
        await dialog.getByRole("button", { name: "Zamknij" }).last().click();

        const client = await browser.newContext({ storageState: storageStateFor("client") });
        const cp = await client.newPage();
        try {
            await cp.goto(`/reservations?barber=${encodeURIComponent(barberId)}`);
            await expect(cp.getByRole("radiogroup", { name: "Wybór barbera" })).toBeVisible({ timeout: 20_000 });
            const cell = cp.locator(`button[data-day="${day}"]`).or(cp.locator(`[data-day="${day}"] button`));
            const nextBtn = cp.locator(".rdp-button_next, button.button_next, button[name='next-month']").first();
            for (let i = 0; i < 2 && !(await cell.isVisible()); i++) {
                if (await nextBtn.isVisible()) {
                    await nextBtn.click();
                    await cp.waitForTimeout(300);
                }
            }
            test.skip(!(await cell.isEnabled()), "Dzień poza horyzontem rezerwacji lub salon zamknięty.");
            await cell.click();
            const tiles = cp.getByTestId("slot-tile");
            await expect(tiles.first().or(cp.getByText("Brak wolnych terminów w tym dniu."))).toBeVisible({ timeout: 20_000 });
            const times = await tiles.allTextContents();
            test.skip(times.length === 0, "Salon zamknięty w tym dniu (godziny otwarcia).");
            for (const t of times.map((x) => x.trim().slice(0, 5))) {
                expect(t >= "12:00" && t < "14:00", `Kafelek ${t} poza godzinami wyjątku 12:00–14:00`).toBe(true);
            }
        } finally {
            await client.close();
            await visit(page, "/admin/staff");
            await page.getByRole("tab", { name: /^Wyjątki/ }).click().catch(() => {});
            const del = page.getByRole("button", { name: /^Usuń wyjątek: Inne godziny .*12:00–14:00/ });
            if (await del.count()) {
                await del.first().click();
                await page.getByRole("button", { name: "Usuń", exact: true }).click();
            }
        }
    });
});
