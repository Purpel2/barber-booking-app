/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => {
    const tx = { transaction: { create: vi.fn() } };
    return {
        tx,
        db: {
            reservation: { findUnique: vi.fn() },
            $transaction: vi.fn((cb: (t: unknown) => unknown) => cb(tx)),
        } as any,
        user: { id: "u-barber", role: "STAFF", barber: { id: "b1" }, customPermissions: ["MANAGE_APPOINTMENTS"] } as any,
        notifyAdmins: vi.fn().mockResolvedValue(1),
    };
});

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/admin/audit-logger", () => ({ recordAuditLog: vi.fn() }));
vi.mock("@/lib/finance/staff-alerts", () => ({ notifyAdmins: h.notifyAdmins }));
vi.mock("@/lib/finance/ledger", async (orig) => ({ ...(await orig<typeof import("@/lib/finance/ledger")>()), generateTransactionNumber: vi.fn().mockResolvedValue("T-0001") }));
vi.mock("@/lib/auth/permissions", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/permissions")>()), assertStaffOrAdmin: vi.fn(async () => h.user) }));

import { addLateTipAction, requestCheckoutCorrectionAction } from "@/app/staff/my-chair/actions";

const visit = (over: any = {}) => ({
    id: "r1",
    barberId: "b1",
    userId: "c1",
    status: "COMPLETED",
    startTime: new Date(),
    transaction: { number: "T-0000" },
    user: { fullName: "Jan Klient" },
    barber: { name: "Mateusz" },
    ...over,
});

beforeEach(() => {
    vi.clearAllMocks();
    h.tx.transaction.create.mockResolvedValue({ id: "t1", number: "T-0001" });
});

describe("Napiwek po rozliczeniu", () => {
    it("zapisuje osobną transakcję TIP z formą płatności, bez zmiany rachunku wizyty", async () => {
        h.db.reservation.findUnique.mockResolvedValue(visit());
        const res = await addLateTipAction("r1", 10, "CASH");
        expect(res).toEqual({ success: true, transactionNumber: "T-0001" });
        expect(h.tx.transaction.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({ type: "TIP", totalAmount: 10, tipAmount: 10, paymentType: "CASH", barberId: "b1", userId: "c1" }),
            })
        );
    });
    it("odrzuca: wizyta nierozliczona, inny dzień, cudza wizyta, zła kwota", async () => {
        h.db.reservation.findUnique.mockResolvedValue(visit({ status: "IN_PROGRESS" }));
        expect((await addLateTipAction("r1", 10, "CASH")).success).toBe(false);
        h.db.reservation.findUnique.mockResolvedValue(visit({ startTime: new Date(Date.now() - 3 * 86_400_000) }));
        expect((await addLateTipAction("r1", 10, "CASH")).error).toMatch(/w dniu wizyty/);
        h.db.reservation.findUnique.mockResolvedValue(visit({ barberId: "b2" }));
        expect((await addLateTipAction("r1", 10, "CASH")).success).toBe(false);
        expect((await addLateTipAction("r1", 0, "CASH")).success).toBe(false);
        expect(h.tx.transaction.create).not.toHaveBeenCalled();
    });
});

describe("Zgłoszenie korekty rozliczenia", () => {
    it("powiadamia administratorów z opisem i numerem rachunku", async () => {
        h.db.reservation.findUnique.mockResolvedValue(visit());
        const res = await requestCheckoutCorrectionAction("r1", "Klient brał też brodę");
        expect(res).toEqual({ success: true });
        expect(h.notifyAdmins).toHaveBeenCalledWith(
            h.db,
            expect.objectContaining({ title: "Korekta rozliczenia: Jan Klient", message: expect.stringContaining("rachunek T-0000: Klient brał też brodę") })
        );
    });
    it("za krótki opis: bez wysyłki", async () => {
        expect((await requestCheckoutCorrectionAction("r1", "abc")).success).toBe(false);
        expect(h.notifyAdmins).not.toHaveBeenCalled();
    });
});
