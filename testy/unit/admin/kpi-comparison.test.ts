/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi } from "vitest";

const h = vi.hoisted(() => {
    const db: any = {
        abuseLedger: { findUnique: vi.fn(), upsert: vi.fn(), delete: vi.fn(), deleteMany: vi.fn() },
        user: { findUnique: vi.fn(), update: vi.fn() },
        salonSettings: { findUnique: vi.fn() },
    };
    db.$transaction = vi.fn(async (ops: unknown[]) => ops);
    return { db, audit: vi.fn() };
});
vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: h.audit }));

import { resolveAnalyticsRange, resolveComparisonWindow } from "@/lib/admin/salon-analytics";

describe("Porównanie KPI do tej samej chwili poprzedniego okresu", () => {
    it("dziś 11:00 vs wczoraj do 11:00; wizyty: cały wczorajszy dzień", () => {
        const now = new Date("2026-11-26T10:00:00Z");
        const r = resolveAnalyticsRange({ range: "today" }, now);
        const c = resolveComparisonWindow({ range: "today" }, r, now);
        expect(c.partial).toBe(true);
        expect(c.prevToDate.toISOString()).toBe("2026-11-25T10:00:00.000Z");
        expect(c.realizedLabel).toBe("vs wczoraj do 11:00");
        expect(c.scheduledLabel).toBe("vs cały wczorajszy dzień");
    });
    it("tydzień w czwartek: poprzedni tydzień ucięty w czwartek o tej samej godzinie", () => {
        const now = new Date("2026-11-26T10:00:00Z");
        const r = resolveAnalyticsRange({ range: "week" }, now);
        const c = resolveComparisonWindow({ range: "week" }, r, now);
        expect(c.prevToDate.toISOString()).toBe("2026-11-19T10:00:00.000Z");
        expect(c.realizedLabel).toMatch(/^vs poprzedni tydzień do 19\.11/);
    });
    it("zamknięty okres: pełny vs pełny; cała historia: brak porównania", () => {
        const now = new Date("2026-11-26T10:00:00Z");
        const custom = { range: "custom" as const, from: "2026-10-01", to: "2026-10-31" };
        const r = resolveAnalyticsRange(custom, now);
        const c = resolveComparisonWindow(custom, r, now);
        expect(c.partial).toBe(false);
        expect(c.prevToDate).toEqual(r.prevTo);
        const all = resolveComparisonWindow({ range: "all" }, resolveAnalyticsRange({ range: "all" }, now), now);
        expect(all.realizedLabel).toBeNull();
        expect(all.scheduledLabel).toBeNull();
    });
});
