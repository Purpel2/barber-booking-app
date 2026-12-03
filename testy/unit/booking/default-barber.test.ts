import { describe, it, expect, vi } from "vitest";

const db = vi.hoisted(() => ({
    user: { findMany: vi.fn() },
    reservation: { findMany: vi.fn() },
    transaction: { findMany: vi.fn() },
    barber: { findMany: vi.fn() },
    service: { findMany: vi.fn() },
    promotion: { findMany: vi.fn() },
    membershipPlan: { findMany: vi.fn() },
    staffRole: { findMany: vi.fn() },
    userSubscription: { findMany: vi.fn() },
    review: { findMany: vi.fn() },
    contactInquiry: { findMany: vi.fn() },
    timeOffRequest: { findMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));

import { ANY_BARBER_ID, resolveDefaultBarber } from "@/lib/booking/default-barber";

const barbers = [{ id: "b1" }, { id: "b2" }, { id: "b3" }];

describe("Domyślny barber w rezerwacji", () => {
    it("bez ulubionego → Dowolny barber (zespół > 1); jeden barber → ten barber", () => {
        expect(resolveDefaultBarber({ barbers, favoriteBarberId: null, selectedServices: [] })).toEqual({ barberId: ANY_BARBER_ID, notice: null });
        expect(resolveDefaultBarber({ barbers: [{ id: "solo" }], favoriteBarberId: null, selectedServices: [] }).barberId).toBe("solo");
    });
    it("ulubiony aktywny i wykonuje usługi → ulubiony", () => {
        expect(resolveDefaultBarber({ barbers, favoriteBarberId: "b2", selectedServices: [{ barbers: [{ id: "b2" }] }, { barbers: [] }] })).toEqual({ barberId: "b2", notice: null });
    });
    it("ulubiony nie wykonuje usługi → Dowolny barber z komunikatem", () => {
        expect(resolveDefaultBarber({ barbers, favoriteBarberId: "b2", selectedServices: [{ barbers: [{ id: "b1" }] }] })).toEqual({ barberId: ANY_BARBER_ID, notice: "FAVORITE_CANNOT_PERFORM" });
    });
    it("ulubiony nieaktywny (spoza listy) → Dowolny barber bez komunikatu", () => {
        expect(resolveDefaultBarber({ barbers, favoriteBarberId: "gone", selectedServices: [] })).toEqual({ barberId: ANY_BARBER_ID, notice: null });
    });
});
