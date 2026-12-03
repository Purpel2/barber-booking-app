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

import { paymentBadgeFor } from "@/lib/ui/status-tones";

describe("Wspólna etykieta płatności", () => {
    it.each([
        ["ONLINE", "PAID", "Opłacono online", "success"],
        ["ONLINE", "PENDING", "Oczekuje na płatność online", "warning"],
        ["ON_SITE", "PENDING", "Do zapłaty w salonie", "neutral"],
        ["ON_SITE", "PAID", "Opłacono w salonie", "success"],
        ["ONLINE", "REFUNDED", "Zwrócono", "muted"],
        ["ONLINE", "FAILED", "Płatność nieudana", "danger"],
    ])("%s / %s → %s", (method, status, label, tone) => {
        expect(paymentBadgeFor(method, status)).toMatchObject({ label, tone });
    });
});
