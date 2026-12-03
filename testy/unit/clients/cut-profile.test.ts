import { describe, it, expect, vi, beforeEach } from "vitest";
import { upsertClientCutProfile } from "@/app/staff/my-chair/cut-profile-actions";
import { prisma } from "@/lib/prisma";
import * as permissions from "@/lib/auth/permissions";
import * as auditLogger from "@/lib/admin/audit-logger";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        reservation: { findFirst: vi.fn() },
        user: { findUnique: vi.fn() },
        clientCutProfile: { findUnique: vi.fn(), upsert: vi.fn() },
        auditLog: { create: vi.fn() },
        $transaction: vi.fn(),
    },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const actor = (opts: { role?: "ADMIN" | "STAFF"; barberId?: string | null; permissions?: string[] } = {}) => ({
    id: "u-staff",
    email: "b@freshcut.pl",
    firstName: "Piotr",
    lastName: "Nowak",
    fullName: "Piotr Nowak",
    role: opts.role ?? "STAFF",
    isBlocked: false,
    isArchived: false,
    customPermissions: [],
    staffRole: { id: "r", name: "Barber", isProvider: Boolean(opts.barberId), color: "#000", permissions: opts.permissions ?? [] },
    barber: opts.barberId ? { id: opts.barberId, name: "Piotr Nowak", role: "Barber" } : null,
});

const row = (over: Record<string, unknown> = {}) => ({
    sides: "1.5 mm",
    fade: "Mid fade",
    top: "5–6 cm",
    beard: null,
    product: "Glinka matowa",
    notes: null,
    updatedAt: new Date("2026-11-20T10:00:00.000Z"),
    updatedBy: { fullName: "Piotr Nowak" },
    ...over,
});

describe("Formuła strzyżenia: zapis i odczyt", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(prisma.reservation.findFirst).mockReset();
        vi.mocked(prisma.clientCutProfile.findUnique).mockReset();
        vi.mocked(prisma.clientCutProfile.upsert).mockReset();
        vi.mocked(prisma.user.findUnique).mockReset();
        vi.mocked(prisma.$transaction).mockImplementation(async (cb: unknown) => (cb as (tx: unknown) => unknown)(prisma));
        vi.spyOn(auditLogger, "recordAuditLog").mockResolvedValue(undefined as never);
    });

    it("pierwszy zapis: normalizacja, autor, audyt CREATED", async () => {
        vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValue(actor({ barberId: "barber-1" }) as never);
        vi.mocked(prisma.reservation.findFirst).mockResolvedValue({ id: "res-1" } as never);
        vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "client-1", isArchived: false } as never);
        vi.mocked(prisma.clientCutProfile.findUnique).mockResolvedValue(null);
        vi.mocked(prisma.clientCutProfile.upsert).mockResolvedValue(row({ sides: "1.5 mm, Kark 0.5 mm" }) as never);

        const res = await upsertClientCutProfile("client-1", { sides: "  1.5 mm,   Kark 0.5 mm ", fade: "Mid fade", top: "", beard: null, product: "Glinka matowa", notes: "" });

        expect(res.success).toBe(true);
        expect(res.data?.sides).toBe("1.5 mm, Kark 0.5 mm");
        const arg = vi.mocked(prisma.clientCutProfile.upsert).mock.calls[0][0] as { create: Record<string, unknown>; update: Record<string, unknown> };
        expect(arg.create).toMatchObject({ userId: "client-1", sides: "1.5 mm, Kark 0.5 mm", top: null, notes: null, updatedById: "u-staff" });
        expect(arg.update).toMatchObject({ fade: "Mid fade", updatedById: "u-staff" });
        expect(auditLogger.recordAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: "CLIENT_CUT_PROFILE_CREATED", entityId: "client-1", userId: "u-staff" }));
    });

    it("kolejny zapis: audyt UPDATED ze starymi wartościami", async () => {
        vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValue(actor({ permissions: ["VIEW_CUSTOMERS"] }) as never);
        vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "client-1", isArchived: false } as never);
        const before = { sides: "3 mm", fade: null, top: null, beard: null, product: null, notes: null };
        vi.mocked(prisma.clientCutProfile.findUnique).mockResolvedValue(before as never);
        vi.mocked(prisma.clientCutProfile.upsert).mockResolvedValue(row() as never);

        const res = await upsertClientCutProfile("client-1", { sides: "1.5 mm" });

        expect(res.success).toBe(true);
        expect(auditLogger.recordAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: "CLIENT_CUT_PROFILE_UPDATED", oldValues: before }));
    });

    it("odrzuca zbyt długie pole i nie dotyka bazy", async () => {
        vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValue(actor({ role: "ADMIN" }) as never);

        const res = await upsertClientCutProfile("client-1", { top: "x".repeat(500) });

        expect(res.success).toBe(false);
        expect(res.error).toBeTruthy();
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("zarchiwizowany klient → błąd", async () => {
        vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValue(actor({ role: "ADMIN" }) as never);
        vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "client-1", isArchived: true } as never);

        const res = await upsertClientCutProfile("client-1", { sides: "3 mm" });
        expect(res.error).toBe("Nie znaleziono klienta.");
    });
});
