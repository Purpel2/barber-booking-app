import type { Page } from "@playwright/test";
import { test, expect, visit, useRole, expectNoHorizontalScroll } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

useRole("admin");

const views = (page: Page) => page.getByRole("group", { name: "Widok kalendarza" });
const cards = (page: Page) => page.locator('[role="button"][aria-label*="płatność"]').filter({ visible: true });

async function switchTo(page: Page, label: "Dzień" | "Tydzień") {
    const group = views(page);
    test.skip(!(await group.isVisible()), "Przełącznik widoku ukryty w tym układzie (agenda mobilna).");
    await group.getByRole("button", { name: label, exact: true }).click();
    await expect(group.getByRole("button", { name: label, exact: true })).toHaveAttribute("aria-pressed", "true");
}

test.describe("Kalendarz", () => {
    test("oś dnia i tygodnia zaczyna się o 07:00", async ({ page }) => {
        await visit(page, "/admin/calendar");
        for (const v of ["Dzień", "Tydzień"] as const) {
            await switchTo(page, v);
            await expect(page.getByText("07:00", { exact: true }).filter({ visible: true }).first()).toBeVisible();
            await expect(page.getByText("06:30", { exact: true }).filter({ visible: true })).toHaveCount(0);
        }
    });

    test("karty wizyt nie zawierają przycisków akcji (akcje tylko w szczegółach)", async ({ page }) => {
        await visit(page, "/admin/calendar");
        await switchTo(page, "Tydzień");
        const n = await cards(page).count();
        test.skip(n === 0, "Brak wizyt w bieżącym tygodniu.");
        await expect(cards(page).locator("button")).toHaveCount(0);
    });

    test("najechanie na każdą kartę nie tworzy poziomego przewijania strony", async ({ page }) => {
        await visit(page, "/admin/calendar");
        await switchTo(page, "Tydzień");
        const n = Math.min(await cards(page).count(), 40);
        test.skip(n === 0, "Brak wizyt w bieżącym tygodniu.");
        for (let i = 0; i < n; i++) {
            await cards(page).nth(i).hover({ force: true });
            await expectNoHorizontalScroll(page);
        }
    });

    test("treść karty nie wychodzi poza blok wizyty", async ({ page }) => {
        await visit(page, "/admin/calendar");
        await switchTo(page, "Tydzień");
        const n = Math.min(await cards(page).count(), 40);
        test.skip(n === 0, "Brak wizyt w bieżącym tygodniu.");
        for (let i = 0; i < n; i++) {
            const clip = await cards(page).nth(i).evaluate((el) => getComputedStyle(el).overflow);
            expect(clip, "Karta musi przycinać treść").toBe("hidden");
        }
    });

    test("tydzień: równoległe wizyty jednego dnia nie zasłaniają się", async ({ page }) => {
        await visit(page, "/admin/calendar");
        await switchTo(page, "Tydzień");
        const boxes = await cards(page).evaluateAll((els) =>
            els.map((el, i) => {
                const r = el.getBoundingClientRect();
                const col = el.parentElement;
                const colIndex = col?.parentElement ? Array.from(col.parentElement.children).indexOf(col) : -1;
                return { i, x: r.x, y: r.y, w: r.width, h: r.height, colIndex };
            })
        );
        test.skip(boxes.length < 2, "Za mało wizyt do sprawdzenia nakładania.");
        for (let a = 0; a < boxes.length; a++) {
            for (let b = a + 1; b < boxes.length; b++) {
                const A = boxes[a];
                const B = boxes[b];
                if (A.colIndex !== B.colIndex) continue;
                const overlapX = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
                const overlapY = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
                expect(overlapX > 1 && overlapY > 1, `Karty ${A.i} i ${B.i} nachodzą na siebie`).toBe(false);
            }
        }
    });

    test("zamknięcie szczegółów wizyty zdejmuje blokadę przewijania", async ({ page }) => {
        await visit(page, "/admin/calendar");
        await switchTo(page, "Tydzień");
        test.skip((await cards(page).count()) === 0, "Brak wizyt w bieżącym tygodniu.");
        await cards(page).first().click();
        const sheet = page.getByRole("dialog", { name: /szczegóły wizyty/i });
        await expect(sheet).toBeVisible();
        expect(await page.evaluate(() => document.body.style.overflow)).toBe("hidden");
        await page.keyboard.press("Escape");
        await expect(sheet).toBeHidden();
        expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
    });

    test("po odwołaniu wizyty strona nadal się przewija", async ({ page }) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        await visit(page, "/admin/calendar");
        await switchTo(page, "Tydzień");
        const active = cards(page).filter({ hasNotText: /anulowana/i });
        test.skip((await active.count()) === 0, "Brak wizyt do odwołania.");
        await active.first().click();
        const sheet = page.getByRole("dialog", { name: /szczegóły wizyty/i });
        const cancel = sheet.getByRole("button", { name: /^odwołaj wizytę$/i });
        test.skip((await cancel.count()) === 0, "Ta wizyta nie może zostać odwołana.");
        await cancel.click();
        await page.getByRole("dialog", { name: /odwołaj wizytę klienta/i }).getByRole("button", { name: /potwierdź odwołanie/i }).click();
        await expect(sheet).toBeHidden({ timeout: 20_000 });
        expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
        await page.mouse.wheel(0, 600);
    });

    test("klik w slot poza godzinami salonu wymaga potwierdzenia", async ({ page }) => {
        await visit(page, "/admin/calendar");
        await switchTo(page, "Dzień");
        const outside = page.locator('[title^="Poza godzinami salonu"]').filter({ visible: true }).first();
        test.skip((await outside.count()) === 0, "Brak slotów poza godzinami w tym dniu (godziny salonu obejmują całą oś).");
        await outside.click();
        const dialog = page.getByRole("dialog", { name: /nowa wizyta/i });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByText("Termin poza godzinami pracy salonu lub fryzjera")).toBeVisible();
        await page.keyboard.press("Escape");
    });
});
