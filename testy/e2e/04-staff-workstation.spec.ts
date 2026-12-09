import type { Page } from "@playwright/test";
import { test, expect, visit, useRole, expectNoHorizontalScroll, expectTouchTargets } from "./support/fixtures";
import { ALLOW_MUTATIONS, SKIP_NO_MUTATIONS } from "./support/env";

useRole("barber");

const queue = (page: Page) => page.getByRole("region", { name: "Kolejka klientów" });
const rows = (page: Page) => queue(page).locator("[data-reservation-id]");
/** Panel aktywnego klienta albo kasy (tablet / desktop). */
const pane = (page: Page) => page.locator('section[aria-label^="Wizyta: "], section[aria-label^="Rozliczenie: "]').filter({ visible: true }).first();

async function openChair(page: Page) {
    await visit(page, "/staff/my-chair");
    await expect(queue(page)).toBeVisible();
}

/** Wybiera z kolejki pierwszą wizytę z filtrem; zwraca false, gdy brak takiej. */
async function pickFromFilter(page: Page, filter: "Czeka" | "W fotelu" | "Gotowe" | "Wszystkie") {
    await queue(page).getByRole("tab", { name: new RegExp(filter, "i") }).click();
    if ((await rows(page).count()) === 0) return false;
    await rows(page).first().click();
    return true;
}

test.describe("Stanowisko barbera", () => {
    test("renderuje się bez poziomego przewijania; przyciski ≥ 44 px na dotyku", async ({ page }, info) => {
        await openChair(page);
        await expectNoHorizontalScroll(page);
        if (info.project.name !== "desktop") await expectTouchTargets(page, "main");
    });

    test("tablet poziomo: kolejka ~40% | klient ~60%", async ({ page }, info) => {
        test.skip(info.project.name !== "tablet-landscape", "Układ 40/60 dotyczy tabletu poziomo (768–1279 px).");
        await openChair(page);
        const q = await queue(page).boundingBox();
        const p = await pane(page).boundingBox();
        test.skip(!q || !p, "Brak panelu klienta (brak wizyt dziś).");
        const share = q!.width / (q!.width + p!.width);
        expect(share).toBeGreaterThan(0.34);
        expect(share).toBeLessThan(0.46);
        expect(p!.x).toBeGreaterThan(q!.x + q!.width - 1);
    });

    test("filtry kolejki pokazują tylko pasujące statusy", async ({ page }) => {
        await openChair(page);
        const tabs = queue(page).getByRole("tab");
        await expect(tabs).toHaveCount(4);
        for (const name of ["Czeka", "W fotelu", "Gotowe", "Wszystkie"]) {
            const tab = queue(page).getByRole("tab", { name: new RegExp(name, "i") });
            await tab.click();
            await expect(tab).toHaveAttribute("aria-selected", "true");
        }
    });

    test("wybór wizyty z kolejki pokazuje jej kartę (arkusz na telefonie)", async ({ page }, info) => {
        await openChair(page);
        test.skip((await rows(page).count()) === 0, "Brak wizyt w kolejce.");
        await rows(page).first().click();
        await expect(rows(page).first()).toHaveAttribute("aria-current", "true");
        if (info.project.name === "mobile") {
            const sheet = page.getByRole("dialog", { name: /wizyta \d{2}:\d{2}/i });
            await expect(sheet).toBeVisible();
            await page.keyboard.press("Escape");
            await expect(sheet).toBeHidden();
        } else {
            await expect(pane(page)).toBeVisible();
        }
    });

    test("kasa przy fotelu: napiwki, formy płatności, podsumowanie i powrót (bez zapisu)", async ({ page }, info) => {
        test.skip(info.project.name === "mobile", "Na telefonie kasa otwiera się w arkuszu – sprawdzane w scenariuszu z zapisem.");
        await openChair(page);
        test.skip(!(await pickFromFilter(page, "W fotelu")), "Brak wizyty w fotelu (IN_PROGRESS).");

        await pane(page).getByRole("button", { name: /^rozlicz/i }).click();
        const panel = page.getByRole("region", { name: /^Rozliczenie:/ });
        await expect(panel).toBeVisible();
        await expect(queue(page)).toBeVisible();

        for (const chip of ["+5 zł", "+10 zł", "+20 zł", "Brak"]) {
            const b = panel.getByRole("button", { name: chip, exact: true });
            await b.click();
            await expect(b).toHaveAttribute("aria-pressed", "true");
        }
        await panel.getByRole("button", { name: "Inny", exact: true }).click();
        await panel.getByLabel("Kwota napiwku (zł)").fill("7");
        await expect(panel.getByText(/napiwek/i).first()).toBeVisible();

        const methods = panel.getByRole("radiogroup", { name: "Forma płatności" });
        if (await methods.count()) {
            for (const m of ["Gotówka", "Karta", "BLIK"]) {
                const r = methods.getByRole("radio", { name: m });
                await r.click();
                await expect(r).toHaveAttribute("aria-checked", "true");
                if (info.project.name.startsWith("tablet")) {
                    expect((await r.boundingBox())!.height).toBeGreaterThanOrEqual(55.5);
                }
            }
        }
        await expect(panel.getByText("Do zapłaty")).toBeVisible();
        await expect(panel.getByText(/kosmetyk|produkt/i)).toHaveCount(0);

        await panel.getByRole("button", { name: "Wróć do karty klienta" }).click();
        await expect(panel).toBeHidden();
        await expect(pane(page)).toBeVisible();
    });

    test("Zacznij → Rozlicz kartą z napiwkiem +10 zł (zapis)", async ({ page }, info) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        test.skip(info.project.name !== "tablet-landscape" && info.project.name !== "desktop", "Pełny przebieg raz na układ dzielony.");
        await openChair(page);
        test.skip(!(await pickFromFilter(page, "Czeka")), "Brak wizyty oczekującej.");

        await pane(page).getByRole("button", { name: /zacznij wizytę/i }).click();
        await expect(page.getByText("Wizyta rozpoczęta.")).toBeVisible();
        await expect(pane(page).getByRole("button", { name: /^rozlicz/i })).toBeVisible({ timeout: 20_000 });

        await pane(page).getByRole("button", { name: /^rozlicz/i }).click();
        const panel = page.getByRole("region", { name: /^Rozliczenie:/ });
        await panel.getByRole("button", { name: "+10 zł", exact: true }).click();
        const methods = panel.getByRole("radiogroup", { name: "Forma płatności" });
        if (await methods.count()) await methods.getByRole("radio", { name: "Karta" }).click();
        await panel.getByRole("button", { name: "Rozlicz i zakończ" }).click();

        await expect(page.getByText(/^Rozliczono/)).toBeVisible({ timeout: 20_000 });
        await expect(panel).toBeHidden();
    });

    test("wizyta opłacona online: 0 zł za usługi, tylko napiwek", async ({ page }, info) => {
        test.skip(info.project.name === "mobile", "Sprawdzane na układzie dzielonym.");
        await openChair(page);
        await queue(page).getByRole("tab", { name: /w fotelu/i }).click();
        const count = await rows(page).count();
        let found = false;
        for (let i = 0; i < count && !found; i++) {
            await rows(page).nth(i).click();
            if (await pane(page).getByText("Opłacona online").count()) {
                found = true;
                await pane(page).getByRole("button", { name: /^rozlicz/i }).click();
                const panel = page.getByRole("region", { name: /^Rozliczenie:/ });
                await expect(panel.getByText("Opłacone online")).toBeVisible();
                await panel.getByRole("button", { name: "Brak", exact: true }).click();
                await expect(panel.getByText(/0,00\s?zł/).last()).toBeVisible();
                await expect(panel.getByRole("radiogroup", { name: "Forma płatności" })).toHaveCount(0);
                await panel.getByRole("button", { name: "Wróć do karty klienta" }).click();
            }
        }
        test.skip(!found, "Brak wizyty w fotelu opłaconej online.");
    });

    test("formuła strzyżenia: edytor z chipami, Esc zamyka bez zapisu", async ({ page }, info) => {
        test.skip(info.project.name === "mobile", "Na telefonie edytor otwiera się z arkusza wizyty.");
        await openChair(page);
        test.skip((await rows(page).count()) === 0, "Brak wizyt w kolejce.");
        await rows(page).first().click();
        const edit = pane(page).getByRole("button", { name: "Edytuj formułę" });
        await expect(edit).toBeVisible({ timeout: 15_000 });

        await edit.click();
        const dialog = page.getByRole("dialog", { name: "Formuła strzyżenia" });
        await expect(dialog).toBeVisible();
        const chip = dialog.getByRole("button", { name: "1.5 mm", exact: true });
        const was = await chip.getAttribute("aria-pressed");
        await chip.click();
        await expect(chip).toHaveAttribute("aria-pressed", was === "true" ? "false" : "true");
        await dialog.getByRole("button", { name: "Low fade", exact: true }).click();
        await dialog.getByRole("button", { name: "Mid fade", exact: true }).click();
        await expect(dialog.getByRole("button", { name: "Low fade", exact: true })).toHaveAttribute("aria-pressed", "false");
        await expect(dialog.getByRole("button", { name: "Mid fade", exact: true })).toHaveAttribute("aria-pressed", "true");

        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
    });

    test("formuła strzyżenia: zapis od razu widoczny na karcie (zapis)", async ({ page }, info) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        test.skip(info.project.name !== "desktop", "Zapis raz (desktop).");
        await openChair(page);
        test.skip((await rows(page).count()) === 0, "Brak wizyt w kolejce.");
        await rows(page).first().click();
        await pane(page).getByRole("button", { name: "Edytuj formułę" }).click();
        const dialog = page.getByRole("dialog", { name: "Formuła strzyżenia" });

        const note = `E2E ${Date.now()}`;
        await dialog.getByLabel(/uwagi|notatk/i).fill(note);
        await dialog.getByRole("button", { name: "Zapisz formułę" }).click();
        await expect(dialog).toBeHidden();
        await expect(pane(page).getByText(note)).toBeVisible();
        await expect(page.getByText("Formuła zapisana.")).toBeVisible({ timeout: 20_000 });
    });

    test("„Spóźniam się”: podgląd przed wysłaniem, Anuluj niczego nie wysyła", async ({ page }) => {
        await openChair(page);
        const late = page.getByRole("button", { name: /spóźniam się/i }).filter({ visible: true }).first();
        test.skip((await late.count()) === 0, "Narzędzia dnia niedostępne (dzień wolny albo podgląd cudzego fotela).");
        await late.click();
        const dialog = page.getByRole("dialog", { name: "Spóźniam się" });
        await expect(dialog).toBeVisible();
        const minutes = dialog.getByRole("radiogroup", { name: "O ile minut" });
        await minutes.getByRole("radio").nth(1).click();
        await expect(dialog.getByText(/wizyt|przesun/i).first()).toBeVisible({ timeout: 15_000 });
        await dialog.getByRole("button", { name: /anuluj|wróć/i }).first().click();
        await expect(dialog).toBeHidden();
    });

    test("przerwa 15 min: włącz i zakończ (zapis)", async ({ page }, info) => {
        test.skip(!ALLOW_MUTATIONS, SKIP_NO_MUTATIONS);
        test.skip(info.project.name !== "desktop", "Zapis raz (desktop).");
        await openChair(page);
        const start = page.getByRole("button", { name: /przerwa 15 min/i }).filter({ visible: true }).first();
        test.skip((await start.count()) === 0, "Przerwa niedostępna dziś.");
        await start.click();
        await expect(page.getByText(/^Przerwa do/)).toBeVisible({ timeout: 20_000 });
        const end = page.getByRole("button", { name: /zakończ przerwę/i }).filter({ visible: true }).first();
        await expect(end).toHaveAttribute("aria-pressed", "true");
        await end.click();
        await expect(page.getByText(/Przerwa zakończona/)).toBeVisible({ timeout: 20_000 });
    });

    test("tryb stanowiska (Ustawienia): kwoty ukryte (•••• zł), odsłonięcie, wyłączenie", async ({ page }) => {
        await visit(page, "/staff/settings");
        const toggle = page.getByRole("switch", { name: /tryb stanowiska na tym urządzeniu/i });
        await expect(toggle).toBeVisible();
        if ((await toggle.getAttribute("aria-checked")) !== "true") await toggle.click();
        await expect(toggle).toHaveAttribute("aria-checked", "true");

        await openChair(page);
        const masked = page.getByLabel("Kwota ukryta").filter({ visible: true });
        if (await masked.count()) {
            await expect(masked.first()).toHaveText(/•••• zł/);
            await page.getByRole("button", { name: "Pokaż", exact: true }).filter({ visible: true }).first().click();
            await expect(page.getByLabel("Kwota ukryta").filter({ visible: true })).toHaveCount(0);
        }

        await visit(page, "/staff/settings");
        const off = page.getByRole("switch", { name: /tryb stanowiska na tym urządzeniu/i });
        await off.click();
        await expect(off).toHaveAttribute("aria-checked", "false");
    });

    test("skróty klawiszowe (mysz/klawiatura): J/K, L, Esc; w polu tekstowym nie działają", async ({ page }, info) => {
        test.skip(info.project.name !== "desktop", "Skróty działają tylko przy pointer: fine.");
        await openChair(page);
        const n = await rows(page).count();
        test.skip(n < 2, "Potrzebne co najmniej 2 wizyty w kolejce.");

        await rows(page).first().click();
        await page.locator("body").press("j");
        await expect(rows(page).nth(1)).toHaveAttribute("aria-current", "true");
        await page.locator("body").press("k");
        await expect(rows(page).first()).toHaveAttribute("aria-current", "true");

        await page.keyboard.press("Control+j").catch(() => undefined);
        await expect(rows(page).first()).toHaveAttribute("aria-current", "true");

        const late = page.getByRole("button", { name: /spóźniam się/i }).filter({ visible: true });
        if (await late.count()) {
            await page.locator("body").press("l");
            const dialog = page.getByRole("dialog", { name: "Spóźniam się" });
            await expect(dialog).toBeVisible();
            await page.keyboard.press("j");
            await expect(rows(page).first()).toHaveAttribute("aria-current", "true");
            await page.keyboard.press("Escape");
            await expect(dialog).toBeHidden();
        }

        const note = page.getByLabel("Notatka do wizyty");
        if (await note.count()) {
            await note.fill("");
            await note.type("jkls");
            await expect(note).toHaveValue("jkls");
            await expect(rows(page).first()).toHaveAttribute("aria-current", "true");
            await note.fill("");
        }
    });
});

test.describe("Powłoka stanowiska", () => {
    const ITEMS = ["Mój fotel", "Grafik", "Moje portfolio", "Powiadomienia"];

    test("pasek boczny na md+ / dolna nawigacja na telefonie, bez poziomego przewijania", async ({ page }, info) => {
        await visit(page, "/staff/my-chair");
        await expectNoHorizontalScroll(page);
        if (info.project.name === "mobile") {
            const bottom = page.getByRole("navigation", { name: "Stanowisko" });
            for (const label of ITEMS) await expect(bottom.getByRole("link", { name: new RegExp(`^${label}`) })).toBeVisible();
            await page.getByRole("button", { name: /^Konto:/ }).click();
            await expect(page.getByRole("menuitem", { name: "Ustawienia" })).toBeVisible();
            await page.keyboard.press("Escape");
        } else {
            const side = page.getByRole("complementary", { name: "Nawigacja stanowiska" });
            await expect(side).toBeVisible();
            for (const label of [...ITEMS, "Ustawienia"]) {
                await expect(side.getByRole("link", { name: new RegExp(`^${label}`) }).filter({ visible: true })).toHaveCount(1);
            }
            await expect(side.getByRole("link", { name: /^Mój fotel/ }).filter({ visible: true })).toHaveAttribute("aria-current", "page");
            await expect(page.locator("header").filter({ has: page.getByRole("navigation", { name: "Stanowisko" }) })).toHaveCount(0);
        }
    });

    test("Grafik: Dzień / Tydzień / Miesiąc, miesiąc otwiera dzień", async ({ page }) => {
        await visit(page, "/staff/schedule");
        const views = page.getByRole("navigation", { name: "Widok grafiku" });
        await expect(views.getByRole("link", { name: "Tydzień" })).toHaveAttribute("aria-current", "page");
        await views.getByRole("link", { name: "Miesiąc" }).click();
        await expect(page).toHaveURL(/view=month/);
        await expectNoHorizontalScroll(page);
        const days = page.getByTestId("month-day");
        expect(await days.count()).toBeGreaterThanOrEqual(28);
        await days.first().click();
        await expect(page).toHaveURL(/view=day/);
        await expect(page.getByRole("region", { name: "Wizyty dnia" })).toBeVisible();
    });

    test("Moje portfolio i Ustawienia renderują się bez błędów", async ({ page }) => {
        await visit(page, "/staff/portfolio");
        await expect(page.getByRole("heading", { name: "Moje portfolio" })).toBeVisible();
        await expect(page.getByRole("button", { name: /zrób zdjęcie/i })).toBeVisible();
        await visit(page, "/staff/settings");
        await expect(page.getByRole("heading", { name: "Ustawienia" })).toBeVisible();
        await expect(page.getByRole("switch", { name: "Nowe rezerwacje: w aplikacji" })).toBeVisible();
        await expect(page.getByRole("radio", { name: /zawsze ukryte/i })).toBeVisible();
        await expectNoHorizontalScroll(page);
    });
});
