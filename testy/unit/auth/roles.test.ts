import { describe, it, expect, vi, beforeEach } from "vitest";
import { updateUserAccessAction, updateStaffRole } from "@/app/admin/staff/actions";
import { prisma } from "@/lib/prisma";
import * as permissions from "@/lib/auth/permissions";
import * as auditLoggerModule from "@/lib/admin/audit-logger";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        user: { findUnique: vi.fn(), update: vi.fn() },
        staffRole: { findUnique: vi.fn(), update: vi.fn() },
    },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const manager = {
    id: "me",
    role: "STAFF",
    customPermissions: [],
    staffRole: { id: "role-manager", name: "Manager", isProvider: false, color: "#000", permissions: ["MANAGE_STAFF", "VIEW_FINANCES"] },
};

describe("Role i uprawnienia – blokada samo-degradacji", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(permissions, "assertPermission").mockResolvedValue(manager as never);
        vi.spyOn(auditLoggerModule, "recordAuditLog").mockResolvedValue(undefined as never);
    });

    it("zmiana własnej roli odbierająca VIEW_FINANCES wymaga potwierdzenia", async () => {
        const res = await updateStaffRole("role-manager", {
            name: "Manager",
            isProvider: false,
            color: "#000",
            permissions: ["MANAGE_STAFF"],
        });
        expect(res).toEqual({ requiresConfirmation: true, lostPermissions: ["VIEW_FINANCES"] });
        expect(prisma.staffRole.update).not.toHaveBeenCalled();

        const confirmed = await updateStaffRole(
            "role-manager",
            { name: "Manager", isProvider: false, color: "#000", permissions: ["MANAGE_STAFF"] },
            { confirmSelfDemotion: true }
        );
        expect(confirmed.success).toBe(true);
        expect(prisma.staffRole.update).toHaveBeenCalled();
    });

    it("odebranie sobie MANAGE_STAFF przez zmianę roli osoby wymaga potwierdzenia; cudze konto – nie", async () => {
        vi.mocked(prisma.user.findUnique).mockResolvedValue({
            id: "me",
            role: "STAFF",
            customPermissions: [],
            staffRole: { id: "role-manager", permissions: ["MANAGE_STAFF", "VIEW_FINANCES"] },
        } as never);
        vi.mocked(prisma.staffRole.findUnique).mockResolvedValue({ id: "role-reception", permissions: ["VIEW_SALON_CALENDAR"] } as never);

        const self = await updateUserAccessAction({ userId: "me", staffRoleId: "role-reception", customPermissions: [] });
        expect(self.requiresConfirmation).toBe(true);
        expect(self.lostPermissions).toEqual(["VIEW_FINANCES", "MANAGE_STAFF"]);
        expect(prisma.user.update).not.toHaveBeenCalled();

        vi.mocked(prisma.user.findUnique).mockResolvedValue({
            id: "other",
            role: "STAFF",
            customPermissions: [],
            staffRole: { id: "role-manager", permissions: ["MANAGE_STAFF", "VIEW_FINANCES"] },
        } as never);
        const other = await updateUserAccessAction({ userId: "other", staffRoleId: "role-reception", customPermissions: ["EXPORT_DATA"] });
        expect(other.success).toBe(true);
        expect(prisma.user.update).toHaveBeenCalledWith({
            where: { id: "other" },
            data: { staffRoleId: "role-reception", customPermissions: ["EXPORT_DATA"] },
        });
    });

    it("konto ADMIN nie ma uprawnień indywidualnych do edycji", async () => {
        vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "adm", role: "ADMIN", customPermissions: [], staffRole: null } as never);
        const res = await updateUserAccessAction({ userId: "adm", staffRoleId: null, customPermissions: [] });
        expect(res.error).toBeDefined();
    });
});
