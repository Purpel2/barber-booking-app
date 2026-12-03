"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { revalidatePath } from "next/cache";
import type { DiscountType, PromoTarget } from "@prisma/client";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { addDaysToDayKey, warsawDayStart } from "@/lib/admin/warsaw-range";
import { toWarsawDayKey } from "@/lib/db/locks";
import { SERVICE_PROMO_TARGETS, validatePromoItem, type PromoItemPricing } from "@/lib/promotions-shared";

export interface PromotionStats {
    bookings: number;
    completed: number;
    revenue: number;
    discountGiven: number;
}

export interface AdminPromotionItem {
    id: string;
    name: string;
    discountType: DiscountType;
    discountValue: number;
    targetType: PromoTarget;
    targetId?: string | null;
    startDate: string;
    endDate: string;
    isActive: boolean;
    daysOfWeek: number[];
    startMinute: number | null;
    endMinute: number | null;
    items: PromoItemPricing[];
    stats: PromotionStats;
}

export interface ItemsPromotionInput {
    name: string;
    startDate: string;
    endDate: string;
    daysOfWeek?: number[];
    startMinute?: number | null;
    endMinute?: number | null;
    items: PromoItemPricing[];
}

export interface PromotionInput {
    name: string;
    discountType: DiscountType;
    discountValue: number;
    targetType: PromoTarget;
    targetId?: string;
    startDate: string;
    endDate: string;
    daysOfWeek?: number[];
    startMinute?: number | null;
    endMinute?: number | null;
    sendNotification?: boolean;
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMPTY_STATS: PromotionStats = { bookings: 0, completed: 0, revenue: 0, discountGiven: 0 };
const SERVICE_TARGETS = new Set<string>(SERVICE_PROMO_TARGETS);
const round2 = (n: number) => Math.round(n * 100) / 100;

function revalidatePromotionViews() {
    revalidatePath("/admin/services/promotions");
    revalidatePath("/admin/services");
    revalidatePath("/services");
    revalidatePath("/reservations");
}

const ALL_TARGETS = new Set<string>(["ALL_SERVICES"]);

/** Walidacja + normalizacja: zakres dat w strefie Warszawy (koniec = 23:59:59.999 ostatniego dnia). */
function normalizePromotionInput(data: PromotionInput): { error: string } | { value: Omit<PromotionInput, "startDate" | "endDate" | "sendNotification"> & { startDate: Date; endDate: Date } } {
    if (!data.name.trim()) return { error: "Wprowadź nazwę promocji." };
    if (!(Number(data.discountValue) > 0)) return { error: "Wartość rabatu musi być większa od zera." };
    if (data.discountType === "PERCENTAGE" && data.discountValue > 100) return { error: "Rabat procentowy nie może przekroczyć 100%." };
    if (!SERVICE_TARGETS.has(data.targetType)) return { error: "Promocje obejmują wyłącznie usługi." };
    if (data.targetType === "ITEMS") return { error: "Promocję z cenami per usługa zapisz kreatorem „Ceny promocyjne”." };
    if (!DAY_KEY_RE.test(data.startDate) || !DAY_KEY_RE.test(data.endDate) || data.startDate > data.endDate) {
        return { error: "Nieprawidłowy zakres dat promocji." };
    }
    if (!ALL_TARGETS.has(data.targetType) && !data.targetId?.trim()) {
        return { error: "Wybierz kategorię lub usługę objętą promocją." };
    }

    const days = Array.from(new Set((data.daysOfWeek ?? []).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))).sort();
    const startMinute = data.startMinute ?? null;
    const endMinute = data.endMinute ?? null;
    for (const m of [startMinute, endMinute]) {
        if (m != null && (!Number.isInteger(m) || m < 0 || m > 1440)) return { error: "Nieprawidłowa godzina okna promocji." };
    }
    if (startMinute != null && endMinute != null && startMinute >= endMinute) {
        return { error: "Godzina „od” musi być wcześniejsza niż „do”." };
    }

    return {
        value: {
            name: data.name.trim(),
            discountType: data.discountType,
            discountValue: Number(data.discountValue),
            targetType: data.targetType,
            targetId: ALL_TARGETS.has(data.targetType) ? undefined : data.targetId?.trim(),
            daysOfWeek: days.length === 7 ? [] : days,
            startMinute,
            endMinute,
            startDate: warsawDayStart(data.startDate),
            endDate: new Date(warsawDayStart(addDaysToDayKey(data.endDate, 1)).getTime() - 1),
        },
    };
}

/** Lista promocji z wynikami (atrybucja przez ReservationService.promotionId). */
export async function getAdminPromotions(): Promise<AdminPromotionItem[]> {
    await assertPermission("MANAGE_SERVICES");

    const [promos, booked, completed] = await Promise.all([
        prisma.promotion.findMany({
            where: { targetType: { in: [...SERVICE_PROMO_TARGETS] } },
            include: { items: { select: { serviceId: true, pricingMode: true, value: true } } },
            orderBy: { createdAt: "desc" },
        }),
        prisma.reservationService.groupBy({
            by: ["promotionId"],
            where: { promotionId: { not: null }, reservation: { status: { notIn: ["CANCELLED", "NO_SHOW"] } } },
            _count: { id: true },
        }),
        prisma.reservationService.groupBy({
            by: ["promotionId"],
            where: { promotionId: { not: null }, reservation: { status: "COMPLETED" } },
            _count: { id: true },
            _sum: { priceAtBooking: true, discountAmount: true },
        }),
    ]);

    const bookedById = new Map(booked.map((b) => [b.promotionId, b._count.id]));
    const completedById = new Map(completed.map((c) => [c.promotionId, c]));

    return promos.map((p) => {
        const c = completedById.get(p.id);
        return {
            id: p.id,
            name: p.name,
            discountType: p.discountType,
            discountValue: Number(p.discountValue),
            targetType: p.targetType,
            targetId: p.targetId,
            startDate: p.startDate.toISOString(),
            endDate: p.endDate.toISOString(),
            isActive: p.isActive,
            daysOfWeek: p.daysOfWeek ?? [],
            startMinute: p.startMinute,
            endMinute: p.endMinute,
            items: p.items.map((i) => ({ serviceId: i.serviceId, pricingMode: i.pricingMode, value: Number(i.value) })),
            stats: {
                ...EMPTY_STATS,
                bookings: bookedById.get(p.id) ?? 0,
                completed: c?._count.id ?? 0,
                revenue: round2(Number(c?._sum.priceAtBooking ?? 0)),
                discountGiven: round2(Number(c?._sum.discountAmount ?? 0)),
            },
        };
    });
}

/** Tworzy promocję (opcjonalnie z ograniczeniami off-peak). */
export async function createPromotion(data: PromotionInput) {
    const admin = await assertPermission("MANAGE_SERVICES");
    const normalized = normalizePromotionInput(data);
    if ("error" in normalized) return { error: normalized.error };
    const v = normalized.value;

    try {
        const promo = await prisma.promotion.create({
            data: {
                name: v.name,
                discountType: v.discountType,
                discountValue: v.discountValue,
                targetType: v.targetType,
                targetId: v.targetId ?? null,
                startDate: v.startDate,
                endDate: v.endDate,
                daysOfWeek: v.daysOfWeek ?? [],
                startMinute: v.startMinute ?? null,
                endMinute: v.endMinute ?? null,
                isActive: true,
            },
        });

        await recordAuditLog({
            userId: admin.id,
            action: "PROMOTION_CREATED",
            entity: "Promotion",
            entityId: promo.id,
            newValues: { ...v, startDate: data.startDate, endDate: data.endDate },
        });

        if (data.sendNotification) {
            const users = await prisma.user.findMany({ where: { isArchived: false, role: "USER" }, select: { id: true } });
            if (users.length > 0) {
                const discountText = `${v.discountValue}${v.discountType === "PERCENTAGE" ? "%" : " zł"}`;
                await prisma.notification.createMany({
                    data: users.map((u) => ({
                        userId: u.id,
                        title: `Nowa promocja: ${v.name}!`,
                        message: `Rabat ${discountText} w Fresh Cut Barbershop. Oferta ważna do ${data.endDate.split("-").reverse().join(".")}.`,
                        type: "PROMOTION",
                        linkUrl: "/reservations",
                    })),
                });
            }
        }

        revalidatePromotionViews();
        return { success: true, promotionId: promo.id };
    } catch (error) {
        console.error("Błąd podczas tworzenia promocji:", error);
        return { error: "Wystąpił błąd podczas dodawania promocji." };
    }
}

/** Przełącza aktywność promocji. */
export async function togglePromotionStatus(id: string) {
    await assertPermission("MANAGE_SERVICES");
    try {
        const current = await prisma.promotion.findUnique({ where: { id }, select: { isActive: true } });
        if (!current) return { error: "Nie znaleziono promocji." };
        await prisma.promotion.update({ where: { id }, data: { isActive: !current.isActive } });
        revalidatePromotionViews();
        return { success: true };
    } catch (error) {
        console.error("Błąd podczas zmiany statusu promocji:", error);
        return { error: "Wystąpił błąd serwera." };
    }
}

/**
 * Usuwa promocję. Promocji z przypisanymi wizytami nie usuwamy (utrata atrybucji i ROI) — wyłącz ją.
 */
export async function deletePromotion(id: string) {
    const admin = await assertPermission("MANAGE_SERVICES");
    try {
        const [used, sold] = await Promise.all([
            prisma.reservationService.count({ where: { promotionId: id } }),
            prisma.saleItem.count({ where: { promotionId: id } }),
        ]);
        if (used > 0 || sold > 0) {
            return { error: "Promocja ma już wyniki — wyłącz ją zamiast usuwać, żeby je zachować." };
        }
        await prisma.promotion.delete({ where: { id } });
        await recordAuditLog({ userId: admin.id, action: "PROMOTION_DELETED", entity: "Promotion", entityId: id });
        revalidatePromotionViews();
        return { success: true };
    } catch (error) {
        console.error("Błąd podczas usuwania promocji:", error);
        return { error: "Wystąpił błąd podczas usuwania promocji." };
    }
}

/** Duplikuje promocję jako nieaktywną kopię roboczą na najbliższe 14 dni. */
export async function duplicatePromotion(promoId: string): Promise<{ error?: string; success?: boolean; promotion?: AdminPromotionItem }> {
    await assertPermission("MANAGE_SERVICES");
    try {
        const source = await prisma.promotion.findUnique({ where: { id: promoId }, include: { items: true } });
        if (!source) return { error: "Nie znaleziono promocji źródłowej." };
        if (!SERVICE_TARGETS.has(source.targetType)) return { error: "Promocje obejmują wyłącznie usługi." };

        const today = toWarsawDayKey(new Date());
        const duplicated = await prisma.promotion.create({
            data: {
                name: `${source.name} (Kopia)`,
                discountType: source.discountType,
                discountValue: source.discountValue,
                targetType: source.targetType,
                targetId: source.targetId,
                daysOfWeek: source.daysOfWeek,
                startMinute: source.startMinute,
                endMinute: source.endMinute,
                startDate: warsawDayStart(today),
                endDate: new Date(warsawDayStart(addDaysToDayKey(today, 15)).getTime() - 1),
                isActive: false,
                ...(source.items.length
                    ? { items: { create: source.items.map((i) => ({ serviceId: i.serviceId, pricingMode: i.pricingMode, value: i.value })) } }
                    : {}),
            },
        });

        revalidatePromotionViews();
        return {
            success: true,
            promotion: {
                id: duplicated.id,
                name: duplicated.name,
                discountType: duplicated.discountType,
                discountValue: Number(duplicated.discountValue),
                targetType: duplicated.targetType,
                targetId: duplicated.targetId,
                startDate: duplicated.startDate.toISOString(),
                endDate: duplicated.endDate.toISOString(),
                isActive: duplicated.isActive,
                daysOfWeek: duplicated.daysOfWeek,
                startMinute: duplicated.startMinute,
                endMinute: duplicated.endMinute,
                items: source.items.map((i) => ({ serviceId: i.serviceId, pricingMode: i.pricingMode, value: Number(i.value) })),
                stats: EMPTY_STATS,
            },
        };
    } catch (error) {
        console.error("Błąd podczas duplikowania promocji:", error);
        return { error: "Wystąpił błąd podczas duplikowania promocji." };
    }
}

/**
 * Zapis promocji z ceną dla każdej pozycji (tworzenie albo edycja).
 * Ceny zarezerwowanych wizyt się nie zmieniają, bo są zapisane w ReservationService.priceAtBooking.
 */
export async function saveItemsPromotionAction(
    input: ItemsPromotionInput,
    promotionId?: string
): Promise<{ success?: boolean; error?: string; promotionId?: string; warnings?: string[] }> {
    const admin = await assertPermission("MANAGE_SERVICES");
    if (!input.name.trim()) return { error: "Wprowadź nazwę promocji." };
    if (!DAY_KEY_RE.test(input.startDate) || !DAY_KEY_RE.test(input.endDate) || input.startDate > input.endDate) {
        return { error: "Nieprawidłowy zakres dat promocji." };
    }
    const unique = new Map(input.items.map((i) => [i.serviceId, i]));
    if (unique.size === 0) return { error: "Dodaj co najmniej jedną usługę lub pakiet." };
    if (unique.size > 50) return { error: "Maksymalnie 50 pozycji w jednej promocji." };

    const startMinute = input.startMinute ?? null;
    const endMinute = input.endMinute ?? null;
    for (const m of [startMinute, endMinute]) {
        if (m != null && (!Number.isInteger(m) || m < 0 || m > 1440)) return { error: "Nieprawidłowa godzina okna promocji." };
    }
    if (startMinute != null && endMinute != null && startMinute >= endMinute) return { error: "Godzina „od” musi być wcześniejsza niż „do”." };
    const days = Array.from(new Set((input.daysOfWeek ?? []).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))).sort();

    const services = await prisma.service.findMany({ where: { id: { in: [...unique.keys()] } }, select: { id: true, name: true, price: true } });
    if (services.length !== unique.size) return { error: "Część usług nie istnieje. Odśwież stronę." };
    const warnings: string[] = [];
    for (const svc of services) {
        const item = unique.get(svc.id)!;
        const check = validatePromoItem({ pricingMode: item.pricingMode, value: Number(item.value) }, Number(svc.price));
        if ("error" in check) return { error: `${svc.name}: ${check.error}` };
        if (check.warning) warnings.push(`${svc.name}: ${check.warning}`);
    }

    const data = {
        name: input.name.trim(),
        discountType: "PERCENTAGE" as const,
        discountValue: 0,
        targetType: "ITEMS" as const,
        targetId: null,
        startDate: warsawDayStart(input.startDate),
        endDate: new Date(warsawDayStart(addDaysToDayKey(input.endDate, 1)).getTime() - 1),
        daysOfWeek: days.length === 7 ? [] : days,
        startMinute,
        endMinute,
    };
    const items = [...unique.values()].map((i) => ({ serviceId: i.serviceId, pricingMode: i.pricingMode, value: Number(i.value) }));

    try {
        const saved = await prisma.$transaction(async (tx) => {
            if (promotionId) {
                const existing = await tx.promotion.findUnique({ where: { id: promotionId }, select: { targetType: true } });
                if (!existing || existing.targetType !== "ITEMS") throw new Error("NOT_ITEMS");
                await tx.promotionItem.deleteMany({ where: { promotionId } });
                return tx.promotion.update({ where: { id: promotionId }, data: { ...data, items: { create: items } }, select: { id: true } });
            }
            return tx.promotion.create({ data: { ...data, isActive: true, items: { create: items } }, select: { id: true } });
        });
        await recordAuditLog({
            userId: admin.id,
            action: promotionId ? "PROMOTION_UPDATED" : "PROMOTION_CREATED",
            entity: "Promotion",
            entityId: saved.id,
            newValues: { ...input, items },
        });
        revalidatePromotionViews();
        return { success: true, promotionId: saved.id, warnings };
    } catch (error) {
        if (error instanceof Error && error.message === "NOT_ITEMS") return { error: "Tę promocję edytuje się w zwykłym formularzu." };
        console.error("Błąd zapisu promocji z cenami:", error);
        return { error: "Nie udało się zapisać promocji." };
    }
}
