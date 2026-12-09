"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { revalidatePath } from "next/cache";
import { notifyUser } from "@/lib/notifications/notify-user";
import type { ReviewReplyTemplateItem } from "@/lib/cms/review-reply-templates";

/**
 * Powiadomienie autora opinii o jej ukryciu albo przywróceniu na stronie.
 * @param review - Autor, barber i nowy stan publikacji.
 */
async function notifyReviewVisibility(review: { userId: string; barberName: string; isApproved: boolean }): Promise<void> {
    await notifyUser(
        review.userId,
        review.isApproved
            ? { title: "Twoja opinia jest znowu widoczna", message: `Opinia o wizycie u ${review.barberName} wróciła na stronę salonu.`, type: "ANNOUNCEMENT", linkUrl: "/reviews" }
            : {
                  title: "Twoja opinia została ukryta",
                  message: `Opinia o wizycie u ${review.barberName} nie jest widoczna na stronie, bo nie spełnia zasad publikacji. W razie pytań napisz do salonu.`,
                  type: "ANNOUNCEMENT",
                  linkUrl: "/contact",
              }
    );
}

export interface AdminReviewItem {
    id: string;
    rating: number;
    comment: string | null;
    adminReply: string | null;
    isApproved: boolean;
    createdAt: string;
    user: {
        id: string;
        firstName: string;
        lastName: string;
        avatarUrl: string | null;
        email: string | null;
    };
    barber: {
        id: string;
        name: string;
    };
    reservation?: {
        id: string;
        startTime: string;
        services: {
            service: {
                name: string;
            };
        }[];
    } | null;
}

export interface AdminFaqItem {
    id: string;
    question: string;
    answer: string;
    category: string;
    order: number;
    isPublished: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface ReviewPromptSettings {
    enabled: boolean;
    googleReviewUrl: string;
    delayHours: number;
}

export interface CmsOverviewData {
    reviews: AdminReviewItem[];
    faqItems: AdminFaqItem[];
    replyTemplates: ReviewReplyTemplateItem[];
    barbers: { id: string; name: string }[];
    reviewPrompt: ReviewPromptSettings;
    stats: {
        totalReviews: number;
        averageRating: number;
        pendingReviewsCount: number;
        publishedFaqCount: number;
    };
}

/** Dane zakładki CMS: opinie z autorami, pytania FAQ, formułki odpowiedzi, barberzy, statystyki ocen i ustawienia próśb o opinię. */
export async function getCmsOverviewData(): Promise<CmsOverviewData> {
    await assertPermission("MANAGE_COMMUNICATIONS");

    const [reviews, faqItems, barbers, reviewAgg, reviewPrompt, replyTemplates] = await Promise.all([
        prisma.review.findMany({
            orderBy: { createdAt: "desc" },
            include: {
                user: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        avatarUrl: true,
                        email: true,
                    },
                },
                barber: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
                reservation: {
                    select: {
                        id: true,
                        startTime: true,
                        services: {
                            select: {
                                service: {
                                    select: {
                                        name: true,
                                    },
                                },
                            },
                        },
                    },
                },
            },
        }),
        prisma.publicFaqItem.findMany({
            orderBy: [{ order: "asc" }, { createdAt: "asc" }],
        }),
        prisma.barber.findMany({
            where: { isActive: true },
            select: { id: true, name: true },
            orderBy: { name: "asc" },
        }),
        prisma.review.aggregate({
            _count: { _all: true },
            _avg: { rating: true },
        }),
        prisma.salonSettings.findUnique({
            where: { id: "default" },
            select: { reviewPromptEnabled: true, googleReviewUrl: true, reviewPromptDelayHours: true },
        }),
        prisma.reviewReplyTemplate.findMany({
            orderBy: [{ order: "asc" }, { createdAt: "asc" }],
            select: { id: true, label: true, text: true, minRating: true, maxRating: true, order: true },
        }),
    ]);

    const pendingReviewsCount = reviews.filter((r) => !r.isApproved).length;
    const publishedFaqCount = faqItems.filter((f) => f.isPublished).length;
    const avg = reviewAgg._avg.rating ?? 0;

    return {
        reviews: reviews.map((r) => ({
            id: r.id,
            rating: r.rating,
            comment: r.comment,
            adminReply: r.adminReply,
            isApproved: r.isApproved,
            createdAt: r.createdAt.toISOString(),
            user: {
                id: r.user.id,
                firstName: r.user.firstName,
                lastName: r.user.lastName,
                avatarUrl: r.user.avatarUrl,
                email: r.user.email,
            },
            barber: {
                id: r.barber.id,
                name: r.barber.name,
            },
            reservation: r.reservation
                ? {
                      id: r.reservation.id,
                      startTime: r.reservation.startTime.toISOString(),
                      services: r.reservation.services,
                  }
                : null,
        })),
        faqItems: faqItems.map((f) => ({
            id: f.id,
            question: f.question,
            answer: f.answer,
            category: f.category,
            order: f.order,
            isPublished: f.isPublished,
            createdAt: f.createdAt.toISOString(),
            updatedAt: f.updatedAt.toISOString(),
        })),
        replyTemplates,
        barbers,
        stats: {
            totalReviews: reviewAgg._count._all,
            averageRating: avg > 0 ? Number(avg.toFixed(1)) : 0,
            pendingReviewsCount,
            publishedFaqCount,
        },
        reviewPrompt: {
            enabled: reviewPrompt?.reviewPromptEnabled ?? false,
            googleReviewUrl: reviewPrompt?.googleReviewUrl ?? "",
            delayHours: reviewPrompt?.reviewPromptDelayHours ?? 3,
        },
    };
}

/** Publikuje albo ukrywa opinię klienta. */
export async function toggleReviewApproval(reviewId: string, isApproved: boolean) {
    try {
        const admin = await assertPermission("MANAGE_COMMUNICATIONS");

        const before = await prisma.review.findUnique({ where: { id: reviewId }, select: { isApproved: true } });
        const updated = await prisma.review.update({
            where: { id: reviewId },
            data: { isApproved },
            include: { barber: { select: { name: true } } },
        });
        if (before && before.isApproved !== isApproved) {
            await notifyReviewVisibility({ userId: updated.userId, barberName: updated.barber.name, isApproved });
        }

        await recordAuditLog({
            userId: admin.id,
            action: isApproved ? "REVIEW_APPROVED" : "REVIEW_REJECTED",
            entity: "Review",
            entityId: reviewId,
            newValues: { isApproved },
        });

        revalidatePath("/admin/cms");
        revalidatePath("/reviews");
        revalidatePath("/");

        return { success: true, isApproved: updated.isApproved };
    } catch (err: unknown) {
        console.error("Błąd toggleReviewApproval:", err);
        return { error: err instanceof Error ? err.message : "Błąd podczas zmiany statusu opinii." };
    }
}

/** Zapisuje odpowiedź salonu na opinię (min. 3 znaki). */
export async function replyToReview(reviewId: string, replyText: string) {
    try {
        const admin = await assertPermission("MANAGE_COMMUNICATIONS");

        const trimmed = replyText.trim();
        if (trimmed.length < 3) {
            return { error: "Odpowiedź na opinię musi mieć minimum 3 znaki." };
        }

        const before = await prisma.review.findUnique({ where: { id: reviewId }, select: { adminReply: true } });
        const updated = await prisma.review.update({
            where: { id: reviewId },
            data: { adminReply: trimmed },
        });
        if (!before?.adminReply) {
            await notifyUser(updated.userId, {
                title: "Salon odpowiedział na Twoją opinię",
                message: trimmed.length > 200 ? `${trimmed.slice(0, 200)}…` : trimmed,
                type: "MESSAGE",
                linkUrl: "/reviews",
            });
        }

        await recordAuditLog({
            userId: admin.id,
            action: "REVIEW_REPLY_UPDATED",
            entity: "Review",
            entityId: reviewId,
            newValues: { adminReply: trimmed },
        });

        revalidatePath("/admin/cms");
        revalidatePath("/reviews");
        revalidatePath("/");

        return { success: true, adminReply: updated.adminReply };
    } catch (err: unknown) {
        console.error("Błąd replyToReview:", err);
        return { error: err instanceof Error ? err.message : "Błąd podczas zapisywania odpowiedzi." };
    }
}

/** Usuwa publiczną odpowiedź salonu na opinię (opinia zostaje). Klient nie dostaje powiadomienia. */
export async function deleteReviewReply(reviewId: string) {
    try {
        const admin = await assertPermission("MANAGE_COMMUNICATIONS");
        const before = await prisma.review.findUnique({ where: { id: reviewId }, select: { adminReply: true } });
        if (!before) return { error: "Nie znaleziono opinii." };
        await prisma.review.update({ where: { id: reviewId }, data: { adminReply: null } });
        await recordAuditLog({
            userId: admin.id,
            action: "REVIEW_REPLY_DELETED",
            entity: "Review",
            entityId: reviewId,
            oldValues: { adminReply: before.adminReply },
        });
        revalidatePath("/admin/cms");
        revalidatePath("/reviews");
        revalidatePath("/");
        return { success: true };
    } catch (err: unknown) {
        console.error("Błąd deleteReviewReply:", err);
        return { error: "Nie udało się usunąć odpowiedzi." };
    }
}

/** Usuwa opinię klienta. */
export async function deleteReview(reviewId: string) {
    try {
        const admin = await assertPermission("MANAGE_COMMUNICATIONS");

        await prisma.review.delete({
            where: { id: reviewId },
        });

        await recordAuditLog({
            userId: admin.id,
            action: "REVIEW_DELETED",
            entity: "Review",
            entityId: reviewId,
        });

        revalidatePath("/admin/cms");
        revalidatePath("/reviews");
        revalidatePath("/");

        return { success: true };
    } catch (err: unknown) {
        console.error("Błąd deleteReview:", err);
        return { error: err instanceof Error ? err.message : "Błąd podczas usuwania opinii." };
    }
}

/** Dodaje pytanie do FAQ na stronie kontaktu. */
export async function createFaqItem(data: {
    question: string;
    answer: string;
    category?: string;
    order?: number;
    isPublished?: boolean;
}) {
    try {
        const admin = await assertPermission("MANAGE_COMMUNICATIONS");

        const question = data.question.trim();
        const answer = data.answer.trim();

        if (question.length < 5) {
            return { error: "Pytanie FAQ musi mieć co najmniej 5 znaków." };
        }
        if (answer.length < 5) {
            return { error: "Odpowiedź FAQ musi mieć co najmniej 5 znaków." };
        }

        const created = await prisma.publicFaqItem.create({
            data: {
                question,
                answer,
                category: data.category?.trim().toUpperCase() || "OGOLNE",
                order: data.order ?? 0,
                isPublished: data.isPublished ?? true,
            },
        });

        await recordAuditLog({
            userId: admin.id,
            action: "FAQ_ITEM_CREATED",
            entity: "PublicFaqItem",
            entityId: created.id,
            newValues: { question, category: created.category },
        });

        revalidatePath("/admin/cms");
        revalidatePath("/contact");

        return { success: true, item: created };
    } catch (err: unknown) {
        console.error("Błąd createFaqItem:", err);
        return { error: err instanceof Error ? err.message : "Błąd podczas tworzenia pytania FAQ." };
    }
}

/** Aktualizuje pytanie FAQ. */
export async function updateFaqItem(
    id: string,
    data: {
        question?: string;
        answer?: string;
        category?: string;
        order?: number;
        isPublished?: boolean;
    }
) {
    try {
        const admin = await assertPermission("MANAGE_COMMUNICATIONS");

        const updated = await prisma.publicFaqItem.update({
            where: { id },
            data: {
                ...(data.question !== undefined ? { question: data.question.trim() } : {}),
                ...(data.answer !== undefined ? { answer: data.answer.trim() } : {}),
                ...(data.category !== undefined ? { category: data.category.trim().toUpperCase() } : {}),
                ...(data.order !== undefined ? { order: Number(data.order) } : {}),
                ...(data.isPublished !== undefined ? { isPublished: Boolean(data.isPublished) } : {}),
            },
        });

        await recordAuditLog({
            userId: admin.id,
            action: "FAQ_ITEM_UPDATED",
            entity: "PublicFaqItem",
            entityId: id,
            newValues: data,
        });

        revalidatePath("/admin/cms");
        revalidatePath("/contact");

        return { success: true, item: updated };
    } catch (err: unknown) {
        console.error("Błąd updateFaqItem:", err);
        return { error: err instanceof Error ? err.message : "Błąd podczas aktualizacji pytania FAQ." };
    }
}

/** Usuwa pytanie FAQ. */
export async function deleteFaqItem(id: string) {
    try {
        const admin = await assertPermission("MANAGE_COMMUNICATIONS");

        await prisma.publicFaqItem.delete({
            where: { id },
        });

        await recordAuditLog({
            userId: admin.id,
            action: "FAQ_ITEM_DELETED",
            entity: "PublicFaqItem",
            entityId: id,
        });

        revalidatePath("/admin/cms");
        revalidatePath("/contact");

        return { success: true };
    } catch (err: unknown) {
        console.error("Błąd deleteFaqItem:", err);
        return { error: err instanceof Error ? err.message : "Błąd podczas usuwania pytania FAQ." };
    }
}

/** Publikuje albo ukrywa wiele opinii naraz. */
export async function bulkApproveReviews(reviewIds: string[], isApproved = true) {
    try {
        const admin = await assertPermission("MANAGE_COMMUNICATIONS");

        const changed = await prisma.review.findMany({
            where: { id: { in: reviewIds }, isApproved: !isApproved },
            select: { userId: true, barber: { select: { name: true } } },
        });
        await prisma.review.updateMany({
            where: { id: { in: reviewIds } },
            data: { isApproved },
        });
        for (const r of changed) await notifyReviewVisibility({ userId: r.userId, barberName: r.barber.name, isApproved });

        await recordAuditLog({
            userId: admin.id,
            action: isApproved ? "REVIEW_APPROVED" : "REVIEW_REJECTED",
            entity: "Review",
            entityId: "BULK",
            newValues: { count: reviewIds.length, isApproved },
        });

        revalidatePath("/admin/cms");
        revalidatePath("/reviews");

        return { success: true, count: reviewIds.length };
    } catch (err: unknown) {
        console.error("Błąd bulkApproveReviews:", err);
        return { error: err instanceof Error ? err.message : "Błąd podczas masowej moderacji opinii." };
    }
}

/** Zmienia pozycję pytania FAQ na liście. */
export async function reorderFaqItem(faqId: string, newOrder: number) {
    try {
        await assertPermission("MANAGE_COMMUNICATIONS");

        const updated = await prisma.publicFaqItem.update({
            where: { id: faqId },
            data: { order: newOrder },
        });

        revalidatePath("/admin/cms");
        revalidatePath("/contact");

        return { success: true, item: updated };
    } catch (err: unknown) {
        console.error("Błąd reorderFaqItem:", err);
        return { error: err instanceof Error ? err.message : "Błąd podczas zmiany kolejności pytania FAQ." };
    }
}

/** Zapis kolejności FAQ (jedna lista – przeciągnij / strzałki). */
export async function saveFaqOrderAction(orderedIds: string[]) {
    const admin = await assertPermission("MANAGE_COMMUNICATIONS");
    if (orderedIds.length === 0 || new Set(orderedIds).size !== orderedIds.length) {
        return { error: "Nieprawidłowa kolejność." };
    }
    await prisma.$transaction(orderedIds.map((id, order) => prisma.publicFaqItem.update({ where: { id }, data: { order } })));
    await recordAuditLog({ userId: admin.id, action: "FAQ_REORDERED", entity: "PublicFaqItem", entityId: "list", newValues: { count: orderedIds.length } });
    revalidatePath("/admin/cms");
    revalidatePath("/contact");
    return { success: true };
}

/** Ustawienia automatycznej prośby o opinię po wizycie. */
export async function updateReviewPromptSettingsAction(input: ReviewPromptSettings) {
    const admin = await assertPermission("MANAGE_COMMUNICATIONS");
    const url = input.googleReviewUrl.trim();
    if (input.enabled && !/^https:\/\/(g\.page|search\.google\.com|www\.google\.com|maps\.app\.goo\.gl|g\.co)\//.test(url)) {
        return { error: "Podaj link do opinii Google (https://g.page/r/… lub https://search.google.com/local/writereview?…)." };
    }
    const delayHours = Math.round(Number(input.delayHours));
    if (!(delayHours >= 1 && delayHours <= 72)) return { error: "Opóźnienie: 1–72 godziny." };

    await prisma.salonSettings.upsert({
        where: { id: "default" },
        update: { reviewPromptEnabled: input.enabled, googleReviewUrl: url || null, reviewPromptDelayHours: delayHours },
        create: { id: "default", reviewPromptEnabled: input.enabled, googleReviewUrl: url || null, reviewPromptDelayHours: delayHours },
    });
    await recordAuditLog({ userId: admin.id, action: "REVIEW_PROMPT_SETTINGS_UPDATED", entity: "SalonSettings", entityId: "default", newValues: { ...input, googleReviewUrl: url } });
    revalidatePath("/admin/cms");
    return { success: true };
}
