/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { toggleReviewApproval, replyToReview, deleteReview, deleteReviewReply, createFaqItem, updateFaqItem, deleteFaqItem } from "@/app/admin/cms/actions";
import { replyToInquiryAction, setInquiryStatusAction } from "@/app/admin/communications/inbox-actions";
import { sendEmail } from "@/lib/notifications/email-dispatcher";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";

vi.mock("@/lib/prisma", () => {
    const mockPrisma: any = {
        review: {
            findUnique: vi.fn().mockResolvedValue(null),
            findMany: vi.fn(),
            aggregate: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        },
        publicFaqItem: {
            findMany: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        },
        contactInquiry: {
            findMany: vi.fn(),
            findUnique: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        },
        inquiryMessage: { create: vi.fn() },
        notification: { create: vi.fn() },
        $transaction: vi.fn(async (arg: unknown) => (Array.isArray(arg) ? Promise.all(arg) : arg)),
        barber: {
            findMany: vi.fn(),
        },
    };
    return { prisma: mockPrisma };
});

vi.mock("@/lib/auth/permissions", () => ({
    assertPermission: vi.fn().mockResolvedValue({ id: "admin-user-1", role: "ADMIN" }),
}));

vi.mock("@/lib/admin/audit-logger", () => ({
    recordAuditLog: vi.fn().mockResolvedValue(true),
}));

vi.mock("@/lib/notifications/email-dispatcher", () => ({
    sendEmail: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

import { prisma } from "@/lib/prisma";

describe("CMS: moderacja opinii, FAQ i uprawnienia", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("1. Moderacja Opinii (Review)", () => {
        it("toggleReviewApproval: zatwierdza opinię, aktualizuje isApproved i rejestruje REVIEW_APPROVED w AuditLog", async () => {
            (prisma.review.update as any).mockResolvedValue({
                id: "rev-1",
                isApproved: true,
            });

            const res = await toggleReviewApproval("rev-1", true);

            expect(res.success).toBe(true);
            expect(res.isApproved).toBe(true);
            expect(prisma.review.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: "rev-1" },
                    data: { isApproved: true },
                })
            );
            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "REVIEW_APPROVED",
                    entity: "Review",
                    entityId: "rev-1",
                })
            );
        });

        it("toggleReviewApproval: ukrywa opinię i rejestruje REVIEW_REJECTED", async () => {
            (prisma.review.update as any).mockResolvedValue({
                id: "rev-2",
                isApproved: false,
            });

            const res = await toggleReviewApproval("rev-2", false);

            expect(res.success).toBe(true);
            expect(res.isApproved).toBe(false);
            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "REVIEW_REJECTED",
                    entity: "Review",
                    entityId: "rev-2",
                })
            );
        });

        it("replyToReview: waliduje długość odpowiedzi (min. 3 znaki) i zapisuje adminReply z audytem", async () => {
            const shortRes = await replyToReview("rev-1", "ok");
            expect(shortRes.error).toBe("Odpowiedź na opinię musi mieć minimum 3 znaki.");
            expect(prisma.review.update).not.toHaveBeenCalled();

            (prisma.review.update as any).mockResolvedValue({
                id: "rev-1",
                adminReply: "Dziękujemy za miłe słowa!",
            });

            const validRes = await replyToReview("rev-1", "Dziękujemy za miłe słowa!");
            expect(validRes.success).toBe(true);
            expect(validRes.adminReply).toBe("Dziękujemy za miłe słowa!");
            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "REVIEW_REPLY_UPDATED",
                    entity: "Review",
                    entityId: "rev-1",
                    newValues: { adminReply: "Dziękujemy za miłe słowa!" },
                })
            );
        });

        it("deleteReview: usuwa opinię z bazy danych i rejestruje REVIEW_DELETED", async () => {
            (prisma.review.delete as any).mockResolvedValue({ id: "rev-spam" });

            const res = await deleteReview("rev-spam");

            expect(res.success).toBe(true);
            expect(prisma.review.delete).toHaveBeenCalledWith({
                where: { id: "rev-spam" },
            });
            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "REVIEW_DELETED",
                    entity: "Review",
                    entityId: "rev-spam",
                })
            );
        });

        it("deleteReviewReply: czyści odpowiedź salonu, opinia zostaje, audyt z poprzednią treścią", async () => {
            (prisma.review.findUnique as any).mockResolvedValueOnce({ adminReply: "Dziękujemy!" });
            (prisma.review.update as any).mockResolvedValue({ id: "rev-1", adminReply: null });

            const res = await deleteReviewReply("rev-1");

            expect(res.success).toBe(true);
            expect(prisma.review.update).toHaveBeenCalledWith({ where: { id: "rev-1" }, data: { adminReply: null } });
            expect(prisma.review.delete).not.toHaveBeenCalledWith({ where: { id: "rev-1" } });
            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({ action: "REVIEW_REPLY_DELETED", entityId: "rev-1", oldValues: { adminReply: "Dziękujemy!" } })
            );
        });
    });

    describe("2. Edytor Bazy Wiedzy FAQ (PublicFaqItem)", () => {
        it("createFaqItem: odrzuca pytania krótsze niż 5 znaków", async () => {
            const res = await createFaqItem({
                question: "Czy?",
                answer: "Wyczerpująca odpowiedź na pytanie",
            });

            expect(res.error).toBe("Pytanie FAQ musi mieć co najmniej 5 znaków.");
            expect(prisma.publicFaqItem.create).not.toHaveBeenCalled();
        });

        it("createFaqItem: poprawnie tworzy pytanie FAQ i zapisuje w AuditLog", async () => {
            (prisma.publicFaqItem.create as any).mockResolvedValue({
                id: "faq-1",
                question: "Jak dojechać do salonu?",
                answer: "Salon znajduje się przy ul. Marszałkowskiej 10/2.",
                category: "OGOLNE",
                order: 1,
                isPublished: true,
                createdAt: new Date(),
                updatedAt: new Date(),
            });

            const res = await createFaqItem({
                question: "Jak dojechać do salonu?",
                answer: "Salon znajduje się przy ul. Marszałkowskiej 10/2.",
                category: "OGOLNE",
                order: 1,
            });

            expect(res.success).toBe(true);
            expect(res.item?.id).toBe("faq-1");
            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "FAQ_ITEM_CREATED",
                    entity: "PublicFaqItem",
                    entityId: "faq-1",
                })
            );
        });

        it("updateFaqItem: aktualizuje treść pytania, status publikacji i audytuje zmianę", async () => {
            (prisma.publicFaqItem.update as any).mockResolvedValue({
                id: "faq-1",
                question: "Zaktualizowane pytanie?",
                isPublished: false,
            });

            const res = await updateFaqItem("faq-1", {
                question: "Zaktualizowane pytanie?",
                isPublished: false,
            });

            expect(res.success).toBe(true);
            expect(prisma.publicFaqItem.update).toHaveBeenCalledWith({
                where: { id: "faq-1" },
                data: expect.objectContaining({
                    question: "Zaktualizowane pytanie?",
                    isPublished: false,
                }),
            });
            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "FAQ_ITEM_UPDATED",
                    entity: "PublicFaqItem",
                    entityId: "faq-1",
                })
            );
        });

        it("deleteFaqItem: usuwa pytanie FAQ z bazy", async () => {
            (prisma.publicFaqItem.delete as any).mockResolvedValue({ id: "faq-1" });

            const res = await deleteFaqItem("faq-1");

            expect(res.success).toBe(true);
            expect(prisma.publicFaqItem.delete).toHaveBeenCalledWith({ where: { id: "faq-1" } });
            expect(recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "FAQ_ITEM_DELETED",
                    entity: "PublicFaqItem",
                    entityId: "faq-1",
                })
            );
        });
    });

    describe("3. Skrzynka zapytań", () => {
        const inquiry = { id: "inq-1", number: 42, email: "jan@example.com", subject: "Voucher", message: "Czy macie vouchery?" };

        it("replyToInquiryAction: min. 5 znaków, wysyła e-mail i ustawia ANSWERED", async () => {
            const shortRes = await replyToInquiryAction("inq-1", "kr");
            expect(shortRes.error).toBeDefined();

            (prisma.contactInquiry.findUnique as any).mockResolvedValue(inquiry);
            (prisma.contactInquiry.update as any).mockResolvedValue({ ...inquiry, status: "ANSWERED" });

            const res = await replyToInquiryAction("inq-1", "Odpowiedź na Twoje zapytanie.");
            expect(res.success).toBe(true);
            expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "jan@example.com", subject: "Re: [#0042] Voucher" }));
            expect(prisma.contactInquiry.update).toHaveBeenCalledWith(
                expect.objectContaining({ where: { id: "inq-1" }, data: expect.objectContaining({ status: "ANSWERED", repliedById: "admin-user-1" }) })
            );
            expect(recordAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: "CONTACT_INQUIRY_ANSWERED", entityId: "inq-1" }));
        });

        it("replyToInquiryAction: nie zapisuje odpowiedzi, gdy e-mail nie wyszedł", async () => {
            (prisma.contactInquiry.findUnique as any).mockResolvedValue(inquiry);
            (sendEmail as any).mockResolvedValueOnce({ success: false, error: "SMTP down" });

            const res = await replyToInquiryAction("inq-1", "Odpowiedź na Twoje zapytanie.");
            expect(res.error).toContain("SMTP down");
            expect(prisma.contactInquiry.update).not.toHaveBeenCalled();
        });

        it("replyToInquiryAction: zgłoszenie z konta – wiadomość w wątku i powiadomienie w aplikacji nawet bez e-maila", async () => {
            (prisma.contactInquiry.findUnique as any).mockResolvedValue({ ...inquiry, userId: "u-client", status: "NEW" });
            (sendEmail as any).mockResolvedValueOnce({ success: false, error: "SMTP down" });

            const res = await replyToInquiryAction("inq-1", "Odpowiedź na Twoje zapytanie.");
            expect(res).toEqual({ success: true, emailed: false, inApp: true });
            expect((prisma as any).inquiryMessage.create).toHaveBeenCalledWith({ data: expect.objectContaining({ inquiryId: "inq-1", authorRole: "SALON", body: "Odpowiedź na Twoje zapytanie." }) });
            expect((prisma as any).notification.create).toHaveBeenCalledWith({
                data: expect.objectContaining({ userId: "u-client", linkUrl: "/profile/notifications?tab=zgloszenia&id=inq-1" }),
            });
        });

        it("setInquiryStatusAction: archiwizuje wiadomość", async () => {
            (prisma.contactInquiry.update as any).mockResolvedValue({ id: "inq-2", status: "ARCHIVED" });
            const res = await setInquiryStatusAction("inq-2", "ARCHIVED");
            expect(res.success).toBe(true);
            expect(prisma.contactInquiry.update).toHaveBeenCalledWith({ where: { id: "inq-2" }, data: { status: "ARCHIVED" } });
            expect(recordAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: "CONTACT_INQUIRY_ARCHIVED", entityId: "inq-2" }));
        });
    });

    describe("4. Uprawnienia i Bezpieczeństwo", () => {
        it("odrzuca żądania użytkowników bez uprawnienia MANAGE_COMMUNICATIONS", async () => {
            (assertPermission as any).mockRejectedValueOnce(new Error("Brak uprawnień"));

            const res = await toggleReviewApproval("rev-1", true);
            expect(res.error).toBe("Brak uprawnień");
            expect(prisma.review.update).not.toHaveBeenCalled();
        });
    });
});
