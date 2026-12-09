import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { generatePrintableGdprHtml, type ClientGdprDataPackage } from "@/lib/admin/gdpr-tools";

const XSS = `<img src=x onerror="alert(1)">`;

const pkg = (): ClientGdprDataPackage => ({
    exportMetadata: { generatedAt: "2026-12-02T10:00:00Z", salonName: "Fresh Cut", salonAddress: "ul. Test 1", dpoContact: "iod@example.test", legalBasis: "art. 15", statement: "Oświadczenie" },
    profile: { id: "u1", fullName: XSS, firstName: XSS, lastName: "X", email: `a${XSS}@b.c`, phone: "+48 123", role: "CLIENT", avatarUrl: null, isGuest: false, isVip: false, noShowCount: 0, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" },
    crmData: { tags: [XSS], preferences: { favoriteDrink: XSS, hairStyle: XSS, allergies: XSS, notes: XSS }, technicalNotes: XSS, restrictions: [] },
    reservations: [{ id: "r1", startTime: "2026-02-01T10:00:00Z", endTime: "2026-02-01T10:30:00Z", status: XSS, totalPrice: 80, paymentMethod: "ON_SITE", paymentStatus: "PAID", barberName: XSS, services: [{ name: XSS, price: 80, duration: 30 }], internalNotes: null }],
    transactions: [{ id: "t1", number: XSS, totalAmount: 80, paymentMethod: XSS, paymentType: XSS, type: "SALE", createdAt: "2026-02-01T10:00:00Z" }],
    subscriptions: [],
    reviews: [],
    notifications: [],
    cutProfile: null,
});

describe("Eksport RODO: wydruk HTML bez wstrzykiwania kodu", () => {
    it("escapuje wszystkie dane z bazy – żaden znacznik z danych klienta nie trafia do HTML", () => {
        const html = generatePrintableGdprHtml(pkg());
        expect(html).not.toContain("<img src=x");
        expect(html).not.toContain('onerror="alert');
        expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    });
});
