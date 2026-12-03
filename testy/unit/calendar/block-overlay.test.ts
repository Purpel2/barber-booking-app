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

import { blockAppliesTo, blockRange, clipToAxis } from "@/lib/calendar/block-match";

describe("Blokady czasu w kalendarzu", () => {
    const tue = { dateStr: "2026-12-01", dayOfWeek: 2 };
    it("zakres dat, dni tygodnia i zakres barbera", () => {
        const once = { scope: "SALON", barberIds: [], startDate: "2026-12-01", endDate: null };
        expect(blockAppliesTo(once, tue)).toBe(true);
        expect(blockAppliesTo(once, { dateStr: "2026-12-02", dayOfWeek: 3 })).toBe(false);
        const weekly = { scope: "BARBER", barberIds: ["b1"], startDate: null, daysOfWeek: [2, 4] };
        expect(blockAppliesTo(weekly, { ...tue, barberId: "b1" })).toBe(true);
        expect(blockAppliesTo(weekly, { ...tue, barberId: "b2" })).toBe(false);
        expect(blockAppliesTo(weekly, tue)).toBe(true);
        const range = { scope: "SALON", barberIds: [], startDate: "2026-11-30", endDate: "2026-12-06", daysOfWeek: [1] };
        expect(blockAppliesTo(range, tue)).toBe(false);
        expect(blockAppliesTo({ scope: "SALON", barberIds: [], dayOfWeek: 2 }, tue)).toBe(true);
    });
    it("rezerwacja bez barbera nie trafia w blokadę barbera (jak dotąd)", () => {
        expect(blockAppliesTo({ scope: "BARBER", barberIds: ["b1"], startDate: "2026-12-01" }, { ...tue, barberId: "" })).toBe(false);
    });
    it("całodniowa i przycięcie do osi 07–20", () => {
        expect(blockRange({ isAllDay: true, startMinute: 600, endMinute: 660 })).toEqual({ startMinute: 0, endMinute: 1440 });
        expect(clipToAxis({ startMinute: 0, endMinute: 1440 }, { startMinute: 420, endMinute: 1200 })).toEqual({ startMinute: 420, endMinute: 1200 });
        expect(clipToAxis({ startMinute: 1260, endMinute: 1320 }, { startMinute: 420, endMinute: 1200 })).toBeNull();
    });
});
