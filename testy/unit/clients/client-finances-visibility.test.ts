/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
    db: { user: { findMany: vi.fn() } } as any,
    viewer: { current: null as any },
}));

vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/permissions", async (orig) => ({
    ...(await orig<typeof import("@/lib/auth/permissions")>()),
    assertPermission: vi.fn(async () => h.viewer.current),
}));

import { getAdminUsers } from "@/app/admin/users/actions";

const staff = (permissions: string[]) => ({
    id: "s",
    email: "s@x.pl",
    firstName: "S",
    lastName: "S",
    fullName: "S",
    role: "STAFF",
    isBlocked: false,
    isArchived: false,
    customPermissions: permissions,
    staffRole: null,
});

beforeEach(() => {
    h.db.user.findMany.mockResolvedValue([
        {
            id: "c1",
            fullName: "Jan Klient",
            email: "c@x.pl",
            role: "USER",
            createdAt: new Date("2026-01-01"),
            isBlocked: false,
            isArchived: false,
            noShowCount: 0,
            subscriptions: [],
            reservations: [{ totalPrice: 90, status: "COMPLETED", startTime: new Date("2026-11-01"), barber: { name: "B" } }],
            transactions: [{ totalAmount: 90 }],
        },
    ]);
});

describe("Kwoty klienta tylko z uprawnieniem „Finanse”", () => {
    it("z „Finansami”: obrót klienta widoczny", async () => {
        h.viewer.current = staff(["VIEW_CUSTOMERS", "VIEW_FINANCES"]);
        const [u] = await getAdminUsers();
        expect(u.totalSpent).toBe(90);
        expect(u.totalVisits).toBe(1);
    });
    it("bez „Finansów”: obrót nie wychodzi z serwera, wizyty zostają", async () => {
        h.viewer.current = staff(["VIEW_CUSTOMERS"]);
        const [u] = await getAdminUsers();
        expect(u.totalSpent).toBeNull();
        expect(u.totalVisits).toBe(1);
    });
});
