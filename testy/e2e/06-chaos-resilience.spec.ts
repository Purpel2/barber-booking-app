import type { Page, Request } from "@playwright/test";
import { test, expect, visit, expectHealthyPage, useRole } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

const NASTY = [
    "",
    " ".repeat(5),
    "<script>alert(1)</script>",
    "'; DROP TABLE \"User\"; --",
    "Zażółć gęślą jaźń ŻÓŁW 🙂",
    "‮odwrócony tekst",
    "a".repeat(5000),
];

/** Liczy żądania Server Actions (POST z nagłówkiem Next-Action) wysłane w trakcie `fn`. */
async function countServerActions(page: Page, fn: () => Promise<void>): Promise<number> {
    let n = 0;
    const onReq = (r: Request) => {
        if (r.method() === "POST" && r.headers()["next-action"]) n++;
    };
    page.on("request", onReq);
    await fn();
    await page.waitForTimeout(1500);
    page.off("request", onReq);
    return n;
}

test.describe("Chaos: strona publiczna i logowanie (bez sesji)", () => {
    test("seria kliknięć „Zaloguj się” wysyła jedno żądanie", async ({ page }) => {
        await visit(page, "/login");
        await page.getByLabel("Adres e-mail").fill("chaos.e2e@freshcut.test");
        await page.getByLabel("Hasło", { exact: true }).fill("Zle-Haslo-123!");
        const submit = page.getByRole("button", { name: /zaloguj się|logowanie/i });
        const sent = await countServerActions(page, async () => {
            await Promise.all(Array.from({ length: 6 }, () => submit.click({ force: true, noWaitAfter: true }).catch(() => undefined)));
        });
        expect(sent, "Liczba wysłanych logowań").toBeLessThanOrEqual(1);
        await expectHealthyPage(page);
    });

    test("seria kliknięć „Utwórz konto” wysyła jedno żądanie", async ({ page }) => {
        await visit(page, "/register");
        await page.locator('input[name="firstName"]').fill("Chaos");
        await page.locator('input[name="lastName"]').fill("E2E");
        await page.locator('input[name="phoneBody"]').fill("500600700");
        await page.locator('input[name="email"]').fill("chaos.duplicate@freshcut.test");
        await page.locator('input[name="password"]').fill("Haslo-Chaos-1!");
        await page.locator('input[name="confirmPassword"]').fill("Haslo-Chaos-2!");
        const submit = page.getByRole("button", { name: /utwórz konto/i });
        const sent = await countServerActions(page, async () => {
            await Promise.all(Array.from({ length: 6 }, () => submit.click({ force: true, noWaitAfter: true }).catch(() => undefined)));
        });
        expect(sent, "Liczba wysłanych rejestracji").toBeLessThanOrEqual(1);
        await expectHealthyPage(page);
    });

    test("znaki specjalne i bardzo długie wartości w formularzu kontaktowym nie psują strony", async ({ page }) => {
        await visit(page, "/contact");
        for (const value of NASTY) {
            await page.locator("#contact-name").fill(value.slice(0, 500));
            await page.locator("#contact-message").fill(value);
            await expectHealthyPage(page);
        }
        expect((await page.locator("#contact-message").inputValue()).length).toBeLessThanOrEqual(2000);
    });

    test("szybkie Esc i nawigacja w trakcie ładowania nie wywracają strony", async ({ page }) => {
        for (const path of ["/", "/services", "/portfolio", "/membership", "/contact"]) {
            await page.goto(path, { waitUntil: "commit" });
            for (let i = 0; i < 8; i++) await page.keyboard.press("Escape");
        }
        await page.waitForLoadState("networkidle").catch(() => undefined);
        await expectHealthyPage(page);
    });

    test("mobilne menu: seria otwarć i zamknięć kończy się spójnym stanem", async ({ page }, info) => {
        test.skip(info.project.name === "desktop", "Menu mobilne poniżej 1280 px.");
        await visit(page, "/");
        const toggle = page.locator('button[aria-controls="mobile-menu"]');
        for (let i = 0; i < 4; i++) {
            await toggle.click();
            await page.locator("#mobile-menu").getByRole("button", { name: "Zamknij menu" }).click();
        }
        await toggle.click();
        await expect(toggle).toHaveAttribute("aria-expanded", "true");
        await expect(page.locator("#mobile-menu")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.locator("#mobile-menu")).toBeHidden();
    });

    test("nieistniejące adresy pokazują stronę 404, nie ekran błędu", async ({ page }) => {
        for (const path of ["/nie-ma-takiej-strony", "/services/%00", "/profile/../../etc/passwd", "/admin/users/%3Cscript%3E"]) {
            const res = await page.goto(path);
            expect(res?.status() ?? 404, path).toBeLessThan(500);
        }
    });
});

test.describe("Chaos: stanowisko barbera", () => {
    useRole("barber");

    test("seria kliknięć „Rozlicz i zakończ” tworzy jedno rozliczenie", async ({ page }, info) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        test.skip(info.project.name !== "desktop", "Zapis raz (desktop).");
        await visit(page, "/staff/my-chair");
        const queue = page.getByRole("region", { name: "Kolejka klientów" });
        await queue.getByRole("tab", { name: /w fotelu/i }).click();
        const row = queue.locator("[data-reservation-id]").first();
        test.skip((await row.count()) === 0, "Brak wizyty w fotelu do rozliczenia.");
        await row.click();
        await page.getByRole("button", { name: /^rozlicz/i }).filter({ visible: true }).first().click();
        const panel = page.getByRole("region", { name: /^Rozliczenie:/ });
        const finish = panel.getByRole("button", { name: "Rozlicz i zakończ" });
        await expect(finish).toBeEnabled();

        const sent = await countServerActions(page, async () => {
            await Promise.all(Array.from({ length: 8 }, () => finish.click({ force: true, noWaitAfter: true }).catch(() => undefined)));
        });
        expect(sent).toBeLessThanOrEqual(3);
        await expect(page.getByText(/^Rozliczono/)).toHaveCount(1, { timeout: 20_000 });
        await expectHealthyPage(page);
    });

    test("formuła strzyżenia: graniczne długości i znaki specjalne są przycinane, UI stabilne", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop", "Raz (desktop).");
        await visit(page, "/staff/my-chair");
        const row = page.locator("[data-reservation-id]").first();
        test.skip((await row.count()) === 0, "Brak wizyt w kolejce.");
        await row.click();
        const edit = page.getByRole("button", { name: "Edytuj formułę" }).filter({ visible: true }).first();
        await expect(edit).toBeVisible({ timeout: 15_000 });
        await edit.click();
        const dialog = page.getByRole("dialog", { name: "Formuła strzyżenia" });
        const sides = dialog.getByLabel(/boki i kark – własny opis/i);
        await sides.fill("x".repeat(400));
        expect((await sides.inputValue()).length).toBeLessThanOrEqual(120);
        for (const v of NASTY.slice(2, 6)) {
            await dialog.getByLabel(/notatki/i).fill(v);
            await expectHealthyPage(page);
        }
        const chip = dialog.getByRole("button", { name: "3 mm", exact: true });
        const was = await chip.getAttribute("aria-pressed");
        for (let i = 0; i < 6; i++) await chip.click();
        await expect(chip).toHaveAttribute("aria-pressed", was ?? "false");
        for (let i = 0; i < 6; i++) await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
    });

    test("szybkie J/K i Esc podczas odświeżania danych nie wywracają stanowiska", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop", "Skróty przy pointer: fine.");
        await page.goto("/staff/my-chair", { waitUntil: "commit" });
        for (let i = 0; i < 10; i++) await page.keyboard.press(i % 3 === 0 ? "Escape" : i % 2 ? "j" : "k");
        await page.waitForLoadState("networkidle").catch(() => undefined);
        for (let i = 0; i < 30; i++) await page.keyboard.press(i % 2 ? "j" : "k");
        await expectHealthyPage(page);
    });
});

test.describe("Chaos: panel administratora", () => {
    useRole("admin");

    test("wyszukiwarka klientów przyjmuje znaki specjalne i długie frazy", async ({ page }) => {
        await visit(page, "/admin/users");
        const search = page.getByRole("searchbox").or(page.getByPlaceholder(/szukaj/i)).filter({ visible: true }).first();
        test.skip((await search.count()) === 0, "Brak pola wyszukiwania.");
        for (const v of NASTY) {
            await search.fill(v);
            await page.waitForTimeout(250);
            await expectHealthyPage(page);
        }
        await search.fill("");
    });

    test("seria Esc i przełączeń widoku w kalendarzu", async ({ page }) => {
        await visit(page, "/admin/calendar");
        const views = page.getByRole("group", { name: "Widok kalendarza" });
        test.skip(!(await views.isVisible()), "Przełącznik widoku ukryty w tym układzie.");
        for (let i = 0; i < 12; i++) {
            await views.getByRole("button", { name: ["Dzień", "Tydzień", "Miesiąc"][i % 3], exact: true }).click({ noWaitAfter: true });
            if (i % 4 === 0) await page.keyboard.press("Escape");
        }
        await page.waitForLoadState("networkidle").catch(() => undefined);
        await expectHealthyPage(page);
    });

    test("szybkie przejścia między modułami (bez czekania na załadowanie)", async ({ page }) => {
        for (const path of ["/admin", "/admin/calendar", "/admin/transactions", "/admin/reports", "/admin/users", "/admin/settings"]) {
            await page.goto(path, { waitUntil: "commit" });
        }
        await page.waitForLoadState("networkidle").catch(() => undefined);
        await expectHealthyPage(page);
    });
});
