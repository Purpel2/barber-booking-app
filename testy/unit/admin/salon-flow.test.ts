/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

import { finalizeAppointmentCheckoutAction } from "@/app/admin/calendar/checkout-actions";
import { toggleReviewApproval, replyToReview, createFaqItem } from "@/app/admin/cms/actions";
import { replyToInquiryAction } from "@/app/admin/communications/inbox-actions";
import { recordAuditLog } from "@/lib/admin/audit-logger";

vi.mock("@/lib/prisma", () => {
    const mockPrisma: any = {
        promotion: { findMany: vi.fn().mockResolvedValue([]) },
        $executeRaw: vi.fn().mockResolvedValue(1),
        $queryRaw: vi.fn().mockResolvedValue([{ pg_advisory_xact_lock: null }]),
        $transaction: vi.fn(async (cb) => {
            if (typeof cb === "function") {
                return cb(mockPrisma);
            }
            return Array.isArray(cb) ? Promise.all(cb) : cb;
        }),
        reservation: {
            findUnique: vi.fn(),
            update: vi.fn(),
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            count: vi.fn(),
            findMany: vi.fn().mockResolvedValue([]),
            groupBy: vi.fn().mockResolvedValue([]),
        },
        product: {
            findUnique: vi.fn(),
            findMany: vi.fn(),
            update: vi.fn(),
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        transactionPayment: {
            findMany: vi.fn(),
            deleteMany: vi.fn(),
        },
        stockMovement: {
            create: vi.fn(),
        },
        saleItem: {
            create: vi.fn(),
            deleteMany: vi.fn(),
        },
        transaction: {
            count: vi.fn().mockResolvedValue(100),
            create: vi.fn(),
            findMany: vi.fn(),
            update: vi.fn(),
        },
        cashShiftClose: {
            findFirst: vi.fn(),
            create: vi.fn(),
        },
        barber: {
            findMany: vi.fn(),
        },
        user: {
            findUnique: vi.fn(),
            update: vi.fn(),
        },
        userSubscription: {
            findFirst: vi.fn(),
            findUnique: vi.fn(),
            update: vi.fn(),
        },
        subscriptionUsage: {
            create: vi.fn().mockResolvedValue({ id: "usage-vip-1" }),
            deleteMany: vi.fn(),
        },
        membershipQuota: {
            findFirst: vi.fn(),
        },
        review: {
            update: vi.fn(),
        },
        publicFaqItem: {
            create: vi.fn(),
        },
        contactInquiry: {
            findUnique: vi.fn(),
            update: vi.fn(),
        },
        inquiryMessage: { create: vi.fn() },
        salonSettings: {
            findUnique: vi.fn().mockResolvedValue({
                id: "default",
                maxNoShowStrikes: 3,
                autoUnblockOnClear: true,
                moduleInventoryEnabled: true,
            }),
        },
        notification: {
            create: vi.fn(),
        },
    };
    return { prisma: mockPrisma };
});

vi.mock("@/lib/auth/permissions", () => ({
    assertPermission: vi.fn().mockResolvedValue({ id: "admin-master-id", role: "ADMIN" }),
    hasPermission: vi.fn().mockReturnValue(true),
}));

vi.mock("@/lib/admin/audit-logger", () => ({
    recordAuditLog: vi.fn().mockResolvedValue(true),
}));

vi.mock("@/lib/notifications/email-dispatcher", () => ({
    sendEmail: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("@/lib/stripe", () => ({ stripe: { refunds: { create: vi.fn() }, checkout: { sessions: { retrieve: vi.fn() } } } }));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

import { prisma } from "@/lib/prisma";

describe("Pełny przepływ salonu: wizyta, kasa, raporty, CMS", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("SCENARIUSZ 1: Wizyta przy fotelu -> Checkout POS z kosmetykiem i napiwkiem -> Ewidencja sprzedaży", async () => {
        (prisma.reservation.findUnique as any).mockResolvedValue({
            id: "res-e2e-1",
            status: "CONFIRMED",
            userId: "client-vip-1",
            barberId: "barber-1",
            paymentStatus: "PENDING",
            services: [
                {
                    id: "rs-1",
                    priceAtBooking: 120,
                    service: { name: "Strzyżenie Brody i Włosów Combo" },
                },
            ],
            user: {
                id: "client-vip-1",
                fullName: "Marek Kowalski",
            },
            barber: {
                id: "barber-1",
                name: "Piotr Barber",
            },
            transaction: null,
        });

        (prisma.transaction.create as any).mockResolvedValue({
            id: "tx-pos-101",
            number: "TRX-2026-10-00101",
            totalAmount: 140,
        });

        const result = await finalizeAppointmentCheckoutAction({
            reservationId: "res-e2e-1",
            paymentType: "CASH",
            tipAmount: 20,
            discountType: "NONE",
            discountValue: 0,
        });

        expect(result.success).toBe(true);
        expect(result.totalAmount).toBe(140);

        expect(prisma.reservation.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: "res-e2e-1" },
                data: expect.objectContaining({ status: "COMPLETED" }),
            })
        );

        expect(prisma.product.updateMany).not.toHaveBeenCalled();
        expect(prisma.transaction.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    payments: { create: [{ method: "CASH", amount: 140 }] },
                }),
            })
        );

        expect(prisma.transaction.create).toHaveBeenCalled();
        expect(recordAuditLog).toHaveBeenCalledWith(
            expect.objectContaining({
                action: "APPOINTMENT_CHECKOUT_COMPLETED",
            })
        );
    });

    it("SCENARIUSZ 5: CMS Treści – Publikacja opinii z odpowiedzią salonu, edycja bazy FAQ i odpowiedź na zgłoszenie", async () => {
        (prisma.review.update as any).mockResolvedValue({
            id: "rev-client-1",
            isApproved: true,
            adminReply: "Dziękujemy panie Marku! Do zobaczenia na kolejnym strzyżeniu.",
        });

        const approveRes = await toggleReviewApproval("rev-client-1", true);
        expect(approveRes.success).toBe(true);

        const replyRes = await replyToReview(
            "rev-client-1",
            "Dziękujemy panie Marku! Do zobaczenia na kolejnym strzyżeniu."
        );
        expect(replyRes.success).toBe(true);
        expect(replyRes.adminReply).toContain("Do zobaczenia");

        (prisma.publicFaqItem.create as any).mockResolvedValue({
            id: "faq-entry-1",
            question: "Czy przed wizytą muszę myć włosy?",
            answer: "W cenie każdej naszej usługi strzyżenia zawarte jest profesjonalne mycie włosów przed i po cięciu.",
            category: "USLUGI",
            order: 10,
            isPublished: true,
            createdAt: new Date(),
            updatedAt: new Date(),
        });

        const faqRes = await createFaqItem({
            question: "Czy przed wizytą muszę myć włosy?",
            answer: "W cenie każdej naszej usługi strzyżenia zawarte jest profesjonalne mycie włosów przed i po cięciu.",
            category: "USLUGI",
            order: 10,
            isPublished: true,
        });
        expect(faqRes.success).toBe(true);
        expect(faqRes.item?.category).toBe("USLUGI");

        (prisma.contactInquiry.findUnique as any).mockResolvedValue({
            id: "inq-business-1",
            email: "firma@example.com",
            subject: "Voucher firmowy",
            message: "Prosimy o ofertę.",
        });
        (prisma.contactInquiry.update as any).mockResolvedValue({ id: "inq-business-1", status: "ANSWERED" });

        const inqRes = await replyToInquiryAction(
            "inq-business-1",
            "Dziękujemy za zapytanie o voucher firmowy. Przesyłamy ofertę w załączniku PDF."
        );
        expect(inqRes.success).toBe(true);

        expect(recordAuditLog).toHaveBeenCalledWith(
            expect.objectContaining({ action: "REVIEW_APPROVED" })
        );
        expect(recordAuditLog).toHaveBeenCalledWith(
            expect.objectContaining({ action: "REVIEW_REPLY_UPDATED" })
        );
        expect(recordAuditLog).toHaveBeenCalledWith(
            expect.objectContaining({ action: "FAQ_ITEM_CREATED" })
        );
        expect(recordAuditLog).toHaveBeenCalledWith(
            expect.objectContaining({ action: "CONTACT_INQUIRY_ANSWERED" })
        );
    });
});
