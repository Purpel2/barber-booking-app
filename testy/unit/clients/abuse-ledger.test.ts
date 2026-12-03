/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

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

import { canonicalPhone, ledgerExpiry, mergeSnapshots, phoneHash, rememberAbuseHistory, restoreAbuseHistory } from "@/lib/clients/abuse-ledger";

describe("Ostrzeżenia zostają po usunięciu konta", () => {
    const SECRET = "test-secret-1234567890";
    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubEnv("ABUSE_LEDGER_SECRET", SECRET);
        h.db.salonSettings.findUnique.mockResolvedValue({ noShowExpirationDays: 60 });
    });
    afterEach(() => vi.unstubAllEnvs());
    const now = new Date("2026-11-26T12:00:00Z");

    it("kanoniczny numer i pseudonim HMAC", () => {
        expect(canonicalPhone("+48", "600 100 200")).toBe("+48600100200");
        expect(canonicalPhone("+48", "000000000")).toBeNull();
        expect(canonicalPhone("+48", "")).toBeNull();
        const a = phoneHash("+48600100200", SECRET);
        expect(a).toMatch(/^[0-9a-f]{64}$/);
        expect(phoneHash("+48600100200", "inny-sekret-123456")).not.toBe(a);
    });
    it("wygasanie: jak ostrzeżenia; blokada 365 dni; czyste konto bez śladu", () => {
        const last = new Date("2026-11-01T12:00:00Z");
        expect(ledgerExpiry({ noShowCount: 2, lastNoShowAt: last, lateCancelCount: 0, isBlocked: false }, now, 60)?.toISOString()).toBe("2026-12-31T12:00:00.000Z");
        expect(ledgerExpiry({ noShowCount: 3, lastNoShowAt: last, lateCancelCount: 0, isBlocked: true }, now, 60)?.toISOString()).toBe("2027-11-26T12:00:00.000Z");
        expect(ledgerExpiry({ noShowCount: 0, lastNoShowAt: null, lateCancelCount: 0, isBlocked: false }, now, 60)).toBeNull();
        expect(ledgerExpiry({ noShowCount: 1, lastNoShowAt: new Date("2026-08-01T00:00:00Z"), lateCancelCount: 0, isBlocked: false }, now, 60)).toBeNull();
    });
    it("łączenie: surowszy stan wygrywa", () => {
        const m = mergeSnapshots(
            { noShowCount: 1, lastNoShowAt: new Date("2026-10-01"), lateCancelCount: 2, isBlocked: false },
            { noShowCount: 3, lastNoShowAt: new Date("2026-11-01"), lateCancelCount: 0, isBlocked: true }
        );
        expect(m).toEqual({ noShowCount: 3, lastNoShowAt: new Date("2026-11-01"), lateCancelCount: 2, isBlocked: true });
    });
    it("anonimizacja zapisuje tylko pseudonim i liczniki", async () => {
        h.db.abuseLedger.findUnique.mockResolvedValue(null);
        const ok = await rememberAbuseHistory(h.db, { phonePrefix: "+48", phoneBody: "600100200", noShowCount: 3, lastNoShowAt: new Date("2026-11-20T00:00:00Z"), lateCancelCount: 1, isBlocked: true }, now);
        expect(ok).toBe(true);
        const arg = h.db.abuseLedger.upsert.mock.calls[0][0];
        expect(arg.where.phoneHash).toBe(phoneHash("+48600100200", SECRET));
        expect(arg.create).toMatchObject({ noShowCount: 3, lateCancelCount: 1, isBlocked: true });
        expect(JSON.stringify(arg)).not.toContain("600100200");
    });
    it("bez sekretu albo bez ostrzeżeń — nic nie zapisujemy", async () => {
        expect(await rememberAbuseHistory(h.db, { phonePrefix: "+48", phoneBody: "600100200", noShowCount: 0, lastNoShowAt: null, lateCancelCount: 0, isBlocked: false }, now)).toBe(false);
        vi.stubEnv("ABUSE_LEDGER_SECRET", "");
        expect(await rememberAbuseHistory(h.db, { phonePrefix: "+48", phoneBody: "600100200", noShowCount: 3, lastNoShowAt: now, lateCancelCount: 0, isBlocked: true }, now)).toBe(false);
        expect(h.db.abuseLedger.upsert).not.toHaveBeenCalled();
    });
    it("nowe konto na ten sam numer dziedziczy ostrzeżenia, wpis znika", async () => {
        h.db.abuseLedger.findUnique.mockResolvedValue({ phoneHash: "x", noShowCount: 3, lastNoShowAt: new Date("2026-11-20T00:00:00Z"), lateCancelCount: 1, isBlocked: true, expiresAt: new Date("2027-11-26T00:00:00Z") });
        h.db.user.findUnique.mockResolvedValue({ noShowCount: 0, lastNoShowAt: null, lateCancelCount: 0, isBlocked: false });
        expect(await restoreAbuseHistory("u_new", "+48", "600100200", now)).toBe(true);
        expect(h.db.user.update).toHaveBeenCalledWith({ where: { id: "u_new" }, data: expect.objectContaining({ noShowCount: 3, isBlocked: true, lateCancelCount: 1 }) });
        expect(h.db.abuseLedger.delete).toHaveBeenCalled();
        expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "ABUSE_HISTORY_RESTORED", entityId: "u_new" }));
    });
    it("wygasły wpis jest kasowany bez przywracania", async () => {
        h.db.abuseLedger.findUnique.mockResolvedValue({ phoneHash: "x", noShowCount: 3, lastNoShowAt: null, lateCancelCount: 0, isBlocked: true, expiresAt: new Date("2026-11-01T00:00:00Z") });
        h.db.abuseLedger.delete.mockResolvedValue({});
        expect(await restoreAbuseHistory("u_new", "+48", "600100200", now)).toBe(false);
        expect(h.db.user.update).not.toHaveBeenCalled();
    });
});
