import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const MIGRATIONS = `${ROOT}prisma/migrations/`;
const RLS_BASELINE = "0_baseline";

describe("RLS w migracjach", () => {
    it("migracja bazowa włącza RLS na wszystkich tabelach public", () => {
        const sql = readFileSync(`${MIGRATIONS}${RLS_BASELINE}/migration.sql`, "utf8");
        expect(sql).toMatch(/pg_tables WHERE schemaname = 'public'/);
        expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
        expect(sql).not.toMatch(/CREATE POLICY/i);
    });

    it("każda nowsza migracja z CREATE TABLE włącza RLS dla nowej tabeli", () => {
        const newer = readdirSync(MIGRATIONS).filter((d) => /^\d{14}_/.test(d));
        for (const dir of newer) {
            const sql = readFileSync(`${MIGRATIONS}${dir}/migration.sql`, "utf8");
            const created = [...sql.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?"?(?:public"?\."?)?"?(\w+)"?/gi)].map((m) => m[1]);
            for (const table of created) {
                expect(sql, `${dir}: brak ENABLE ROW LEVEL SECURITY dla ${table}`).toMatch(new RegExp(`ALTER TABLE "?(?:public"?\\.)?"?${table}"? ENABLE ROW LEVEL SECURITY`, "i"));
            }
        }
    });
});
