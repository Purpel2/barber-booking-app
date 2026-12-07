"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { revalidatePath } from "next/cache";
import type { ServiceCategory } from "@prisma/client";
import { getActiveServicePromotions, calculateServicePrice } from "@/lib/promotions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { uploadServiceImage, type UploadImageResult } from "@/lib/storage/service-images";

export interface AdminServiceItem {
    id: string;
    name: string;
    category: ServiceCategory;
    description: string;
    price: number;
    discountedPrice?: number;
    promoBadge?: string;
    promoName?: string;
    duration: number;
    bufferTime: number;
    imageUrl?: string | null;
    isActive: boolean;
    isOnlineBookable: boolean;
    isAddon: boolean;
    isVipRefresh: boolean;
    addonForIds: string[];
    comboItemIds: string[];
    priceFrom: number;
    priceTo: number;
    reservationsCount: number;
}

/**
 * Pobiera listę wszystkich usług w salonie wraz z liczbą wykonanych rezerwacji.
 */
export async function getAdminServices(): Promise<AdminServiceItem[]> {
    await assertPermission("MANAGE_SERVICES");

    const [services, activePromos, activeBarberIds] = await Promise.all([
        prisma.service.findMany({
            include: {
                _count: { select: { reservations: true } },
                addonFor: { select: { id: true } },
                comboItems: { select: { id: true } },
                barbers: { select: { id: true } },
                barberOverrides: { select: { barberId: true, customPrice: true } },
            },
            orderBy: [{ category: "asc" }, { price: "asc" }],
        }),
        getActiveServicePromotions(),
        prisma.barber.findMany({ where: { isActive: true }, select: { id: true } }).then((b) => b.map((x) => x.id)),
    ]);

    return services.map((s) => {
        const basePrice = Number(s.price);
        const promoCalc = calculateServicePrice({ id: s.id, category: s.category, price: basePrice }, activePromos);
        const range = computeServicePriceRange({
            basePrice,
            performerIds: s.barbers.map((b) => b.id),
            activeBarberIds,
            overrides: s.barberOverrides.map((o) => ({
                barberId: o.barberId,
                customPrice: o.customPrice != null ? Number(o.customPrice) : null,
            })),
        });

        return {
            id: s.id,
            name: s.name,
            category: s.category,
            description: s.description,
            price: basePrice,
            discountedPrice: promoCalc.discountedPrice,
            promoBadge: promoCalc.promoBadge,
            promoName: promoCalc.promoName,
            duration: s.duration,
            bufferTime: s.bufferTime,
            imageUrl: s.imageUrl,
            isActive: s.isActive,
            isOnlineBookable: s.isOnlineBookable,
            isAddon: s.isAddon,
            isVipRefresh: s.isVipRefresh,
            addonForIds: s.addonFor.map((x) => x.id),
            comboItemIds: s.comboItems.map((x) => x.id),
            priceFrom: range.min,
            priceTo: range.max,
            reservationsCount: s._count.reservations,
        };
    });
}

/**
 * Tworzy nową usługę w ofercie salonu.
 */
export async function createService(data: ServiceFormInput) {
    const admin = await assertPermission("MANAGE_SERVICES");

    if (!data.name.trim()) {
        return { error: "Nazwa usługi jest wymagana." };
    }

    const invalid = validateServiceForm(data);
    if (invalid) return { error: invalid };

    try {
        const created = await prisma.service.create({
            data: {
                name: data.name.trim(),
                category: data.category,
                description: data.description.trim(),
                price: data.price,
                duration: data.duration,
                bufferTime: data.bufferTime,
                imageUrl: data.imageUrl?.trim() || null,
                isActive: data.isActive !== undefined ? data.isActive : true,
                isOnlineBookable: data.isOnlineBookable ?? true,
                isAddon: Boolean(data.isAddon),
                isVipRefresh: Boolean(data.isVipRefresh),
                addonFor: data.isAddon && data.addonForIds?.length
                    ? { connect: data.addonForIds.map((id) => ({ id })) }
                    : undefined,
                comboItems: data.category === "COMBO" && data.comboItemIds?.length ? { connect: data.comboItemIds.map((id) => ({ id })) } : undefined,
            },
            select: { id: true },
        });
        await recordAuditLog({
            userId: admin.id,
            action: "SERVICE_CREATED",
            entity: "Service",
            entityId: created.id,
            newValues: { ...data, name: data.name.trim() },
        });

        revalidatePath("/admin/services");
        revalidatePath("/services");
        revalidatePath("/reservations");
        return { success: true, serviceId: created.id };
    } catch (error) {
        console.error("Błąd podczas tworzenia usługi:", error);
        return { error: "Wystąpił błąd podczas dodawania usługi." };
    }
}

/**
 * Aktualizuje istniejącą usługę.
 */
export async function updateService(id: string, data: ServiceFormInput) {
    const admin = await assertPermission("MANAGE_SERVICES");

    const invalid = validateServiceForm(data);
    if (invalid) return { error: invalid };
    if (data.addonForIds?.includes(id)) return { error: "Usługa nie może być dodatkiem do samej siebie." };
    if (data.comboItemIds?.includes(id)) return { error: "Pakiet nie może zawierać samego siebie." };

    try {
        const before = await prisma.service.findUnique({
            where: { id },
            select: { name: true, category: true, description: true, price: true, duration: true, bufferTime: true, imageUrl: true, isActive: true, isOnlineBookable: true, isAddon: true },
        });
        if (!before) return { error: "Nie znaleziono usługi." };
        await prisma.service.update({
            where: { id },
            data: {
                name: data.name.trim(),
                category: data.category,
                description: data.description.trim(),
                price: data.price,
                duration: data.duration,
                bufferTime: data.bufferTime,
                imageUrl: data.imageUrl?.trim() || null,
                ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
                ...(data.isOnlineBookable !== undefined ? { isOnlineBookable: data.isOnlineBookable } : {}),
                ...(data.isVipRefresh !== undefined ? { isVipRefresh: data.isVipRefresh } : {}),
                ...(data.isAddon !== undefined
                    ? {
                          isAddon: data.isAddon,
                          addonFor: { set: data.isAddon ? (data.addonForIds ?? []).map((x) => ({ id: x })) : [] },
                      }
                    : {}),
                ...(data.comboItemIds !== undefined
                    ? { comboItems: { set: data.category === "COMBO" ? data.comboItemIds.map((x) => ({ id: x })) : [] } }
                    : {}),
            },
        });
        await recordAuditLog({
            userId: admin.id,
            action: "SERVICE_UPDATED",
            entity: "Service",
            entityId: id,
            oldValues: { ...before, price: Number(before.price) },
            newValues: data,
        });

        revalidatePath("/admin/services");
        revalidatePath("/services");
        revalidatePath("/reservations");
        return { success: true };
    } catch (error) {
        console.error("Błąd podczas aktualizacji usługi:", error);
        return { error: "Wystąpił błąd podczas zapisywania zmian w usłudze." };
    }
}

/**
 * Przełącza widoczność usługi (Ukrywanie / Odkrywanie w ofercie bez usuwania historii).
 */
export async function toggleServiceVisibility(id: string) {
    const admin = await assertPermission("MANAGE_SERVICES");

    try {
        const current = await prisma.service.findUnique({
            where: { id },
            select: { isActive: true, name: true },
        });

        if (!current) return { error: "Nie znaleziono usługi." };

        const updated = await prisma.service.update({
            where: { id },
            data: { isActive: !current.isActive },
        });
        await recordAuditLog({
            userId: admin.id,
            action: updated.isActive ? "SERVICE_SHOWN" : "SERVICE_HIDDEN",
            entity: "Service",
            entityId: id,
            oldValues: { isActive: current.isActive },
            newValues: { isActive: updated.isActive },
            reason: `${updated.isActive ? "Przywrócenie" : "Ukrycie"} usługi „${current.name}”`,
        });

        revalidatePath("/admin/services");
        revalidatePath("/services");
        revalidatePath("/reservations");
        return { success: true, isActive: updated.isActive };
    } catch (error) {
        console.error("Błąd podczas zmiany widoczności usługi:", error);
        return { error: "Wystąpił błąd serwera." };
    }
}

/**
 * Duplikuje istniejącą usługę jako nieaktywną kopię roboczą.
 */
export async function duplicateService(serviceId: string) {
    const admin = await assertPermission("MANAGE_SERVICES");

    try {
        const source = await prisma.service.findUnique({
            where: { id: serviceId },
        });

        if (!source) return { error: "Nie znaleziono usługi źródłowej." };

        const duplicated = await prisma.service.create({
            data: {
                name: `${source.name} (Kopia)`,
                category: source.category,
                description: source.description,
                price: source.price,
                duration: source.duration,
                bufferTime: source.bufferTime,
                imageUrl: source.imageUrl,
                isActive: false,
                isOnlineBookable: source.isOnlineBookable,
                isAddon: source.isAddon,
                isVipRefresh: source.isVipRefresh,
                vipExcluded: source.vipExcluded,
            },
        });
        await recordAuditLog({
            userId: admin.id,
            action: "SERVICE_DUPLICATED",
            entity: "Service",
            entityId: duplicated.id,
            newValues: { sourceId: serviceId, name: duplicated.name },
            reason: `Kopia robocza usługi „${source.name}”`,
        });

        revalidatePath("/admin/services");
        return {
            success: true,
            service: {
                id: duplicated.id,
                name: duplicated.name,
                category: duplicated.category,
                description: duplicated.description,
                price: Number(duplicated.price),
                duration: duplicated.duration,
                bufferTime: duplicated.bufferTime,
                imageUrl: duplicated.imageUrl,
                isActive: duplicated.isActive,
                isOnlineBookable: duplicated.isOnlineBookable,
                isAddon: duplicated.isAddon,
                isVipRefresh: duplicated.isVipRefresh,
                addonForIds: [],
                comboItemIds: [],
                priceFrom: Number(duplicated.price),
                priceTo: Number(duplicated.price),
                reservationsCount: 0,
            },
        };
    } catch (error) {
        console.error("Błąd podczas duplikowania usługi:", error);
        return { error: "Wystąpił błąd podczas duplikowania usługi." };
    }
}

export interface PricingMatrixBarber {
    id: string;
    name: string;
    role: string;
    imageUrl: string | null;
}

export interface PricingMatrixCell {
    performs: boolean;
    customPrice: number | null;
    customDuration: number | null;
}

export interface PricingMatrixRow {
    serviceId: string;
    name: string;
    category: ServiceCategory;
    isActive: boolean;
    isAddon: boolean;
    basePrice: number;
    baseDuration: number;
    bufferTime: number;
    performedByAll: boolean;
    cells: Record<string, PricingMatrixCell>;
}

export interface PricingMatrix {
    barbers: PricingMatrixBarber[];
    rows: PricingMatrixRow[];
}

/**
 * Macierz Usługi × Barberzy: kto wykonuje usługę oraz indywidualne stawki i czasy.
 */
export async function getServicePricingMatrixAction(): Promise<PricingMatrix> {
    await assertPermission("MANAGE_SERVICES");

    const [barbers, services] = await Promise.all([
        prisma.barber.findMany({
            where: { isActive: true },
            select: { id: true, name: true, role: true, imageUrl: true },
            orderBy: { name: "asc" },
        }),
        prisma.service.findMany({
            include: {
                barbers: { select: { id: true } },
                barberOverrides: { select: { barberId: true, customPrice: true, customDuration: true } },
            },
            orderBy: [{ isAddon: "asc" }, { category: "asc" }, { price: "asc" }],
        }),
    ]);

    return {
        barbers: barbers.map((b) => ({ id: b.id, name: b.name, role: b.role || "Barber", imageUrl: b.imageUrl || null })),
        rows: services.map((s) => {
            const performerIds = new Set(s.barbers.map((b) => b.id));
            const performedByAll = performerIds.size === 0;
            const cells: Record<string, PricingMatrixCell> = {};
            for (const b of barbers) {
                const o = s.barberOverrides.find((x) => x.barberId === b.id);
                cells[b.id] = {
                    performs: performedByAll || performerIds.has(b.id),
                    customPrice: o?.customPrice != null ? Number(o.customPrice) : null,
                    customDuration: o?.customDuration ?? null,
                };
            }
            return {
                serviceId: s.id,
                name: s.name,
                category: s.category,
                isActive: s.isActive,
                isAddon: s.isAddon,
                basePrice: Number(s.price),
                baseDuration: s.duration,
                bufferTime: s.bufferTime,
                performedByAll,
                cells,
            };
        }),
    };
}

/**
 * Ustawia, czy barber wykonuje usługę. Pusta lista = cały zespół, więc wyłączenie jednej osoby
 * przy pustej liście zapisuje jawnie wszystkich pozostałych aktywnych barberów.
 */
export async function setBarberPerformsServiceAction(input: { serviceId: string; barberId: string; performs: boolean }) {
    const admin = await assertPermission("MANAGE_SERVICES");

    try {
        const service = await prisma.service.findUnique({
            where: { id: input.serviceId },
            select: { id: true, name: true, barbers: { select: { id: true } } },
        });
        if (!service) return { error: "Nie znaleziono usługi." };

        const current = service.barbers.map((b) => b.id);
        let next: string[];
        if (input.performs) {
            next = current.length === 0 ? [] : Array.from(new Set([...current, input.barberId]));
        } else {
            const base = current.length === 0
                ? (await prisma.barber.findMany({ where: { isActive: true }, select: { id: true } })).map((b) => b.id)
                : current;
            next = base.filter((id) => id !== input.barberId);
            if (next.length === 0) {
                return { error: "Usługę musi wykonywać co najmniej jedna osoba — ukryj ją w ofercie, jeśli nikt jej nie wykonuje." };
            }
        }

        await prisma.service.update({
            where: { id: input.serviceId },
            data: { barbers: { set: next.map((id) => ({ id })) } },
        });

        await recordAuditLog({
            userId: admin.id,
            action: "SERVICE_PERFORMERS_UPDATED",
            entity: "Service",
            entityId: input.serviceId,
            oldValues: { barberIds: current },
            newValues: { barberIds: next },
            reason: `${input.performs ? "Dodanie" : "Usunięcie"} wykonawcy usługi ${service.name}`,
        });

        revalidatePath("/admin/services");
        revalidatePath("/admin/staff");
        revalidatePath("/reservations");
        return { success: true, performedByAll: next.length === 0 };
    } catch (error) {
        console.error("Błąd zmiany wykonawców usługi:", error);
        return { error: "Nie udało się zapisać przypisania usługi." };
    }
}

/**
 * Zapisuje lub aktualizuje indywidualną stawkę / czas trwania usługi dla danego fryzjera.
 * Jeśli wszystkie parametry niestandardowe są puste (null), usuwa istniejące nadpisanie.
 */
export async function upsertBarberServiceOverrideAction(input: {
    barberId: string;
    serviceId: string;
    customPrice?: number | null;
    customDuration?: number | null;
    customBuffer?: number | null;
    reason?: string;
}) {
    await assertPermission("MANAGE_SERVICES");

    try {
        const { barberId, serviceId, customPrice, customDuration, customBuffer, reason } = input;

        const existing = await prisma.barberServiceOverride.findUnique({
            where: {
                barberId_serviceId: { barberId, serviceId },
            },
        });

        const effectiveBuffer = customBuffer === undefined ? existing?.customBuffer ?? null : customBuffer;

        const isClearing =
            (customPrice === null || customPrice === undefined) &&
            (customDuration === null || customDuration === undefined) &&
            effectiveBuffer === null;

        if (isClearing) {
            if (existing) {
                await prisma.barberServiceOverride.delete({
                    where: { id: existing.id },
                });

                await recordAuditLog({
                    action: "BARBER_SERVICE_OVERRIDE_REMOVED",
                    entity: "BarberServiceOverride",
                    entityId: existing.id,
                    oldValues: existing,
                    reason: reason || "Przywrócenie bazowej ceny i czasu usługi dla pracownika",
                });
            }
        } else {
            const override = await prisma.barberServiceOverride.upsert({
                where: {
                    barberId_serviceId: { barberId, serviceId },
                },
                create: {
                    barberId,
                    serviceId,
                    customPrice: customPrice != null ? customPrice : null,
                    customDuration: customDuration != null ? customDuration : null,
                    customBuffer: effectiveBuffer,
                },
                update: {
                    customPrice: customPrice != null ? customPrice : null,
                    customDuration: customDuration != null ? customDuration : null,
                    customBuffer: effectiveBuffer,
                },
            });

            await recordAuditLog({
                action: existing ? "BARBER_SERVICE_OVERRIDE_UPDATED" : "BARBER_SERVICE_OVERRIDE_CREATED",
                entity: "BarberServiceOverride",
                entityId: override.id,
                oldValues: existing,
                newValues: override,
                reason: reason || "Indywidualna wycena usługi per fryzjer",
            });
        }

        revalidatePath("/admin/services");
        revalidatePath("/admin/calendar");
        revalidatePath("/services");
        revalidatePath("/reservations");

        return { success: true };
    } catch (error) {
        console.error("Błąd podczas zapisywania nadpisania cennika:", error);
        return { error: "Wystąpił błąd podczas zapisywania indywidualnej stawki fryzjera." };
    }
}

/**
 * Wgrywa zdjęcie usługi do magazynu Supabase Storage.
 */
export async function uploadServiceImageAction(formData: FormData): Promise<UploadImageResult> {
    await assertPermission("MANAGE_SERVICES");

    const file = formData.get("file") as File | null;
    if (!file) {
        return { success: false, error: "Nie przesłano żadnego pliku." };
    }

    try {
        const arrayBuffer = await file.arrayBuffer();
        const fileBuffer = Buffer.from(arrayBuffer);

        const result = await uploadServiceImage({
            fileBuffer,
            originalFileName: file.name,
            contentType: file.type,
        });

        if (result.success && result.url) {
            await recordAuditLog({
                action: "SERVICE_IMAGE_UPLOADED",
                entity: "Service",
                entityId: result.url,
                newValues: {
                    fileName: file.name,
                    sizeBytes: file.size,
                    url: result.url,
                },
                reason: `Upload zdjęcia usługi do chmury Storage: ${file.name}`,
            });
        }

        return result;
    } catch (error) {
        console.error("Błąd podczas przetwarzania uploadu zdjęcia usługi:", error);
        return { success: false, error: "Wystąpił błąd podczas przesyłania zdjęcia do magazynu." };
    }
}

export interface ServiceFormInput {
    name: string;
    category: ServiceCategory;
    description: string;
    price: number;
    duration: number;
    bufferTime: number;
    imageUrl?: string;
    isActive?: boolean;
    isOnlineBookable?: boolean;
    isAddon?: boolean;
    isVipRefresh?: boolean;
    addonForIds?: string[];
    comboItemIds?: string[];
}

function validateServiceForm(data: ServiceFormInput): string | null {
    if (!data.name.trim()) return "Nazwa usługi jest wymagana.";
    if (!(data.price >= 0)) return "Cena nie może być ujemna.";
    if (!Number.isInteger(data.duration) || data.duration < 5) return "Czas trwania musi wynosić co najmniej 5 minut.";
    if (!Number.isInteger(data.bufferTime) || data.bufferTime < 0 || data.bufferTime > 120) {
        return "Bufor musi mieścić się w zakresie 0–120 minut.";
    }
    if (data.isAddon && (data.addonForIds?.length ?? 0) === 0) {
        return "Wskaż co najmniej jedną usługę główną, do której pasuje dodatek.";
    }
    if (data.category === "COMBO" && data.comboItemIds && data.comboItemIds.length === 1) {
        return "Pakiet powinien zawierać co najmniej dwie usługi (albo żadnej, jeśli nie ma być podpowiadany).";
    }
    return null;
}

function computeServicePriceRange(input: {
    basePrice: number;
    performerIds: string[];
    activeBarberIds: string[];
    overrides: { barberId: string; customPrice: number | null }[];
}): { min: number; max: number } {
    const performers = input.performerIds.length > 0
        ? input.performerIds.filter((id) => input.activeBarberIds.includes(id))
        : input.activeBarberIds;
    const prices = performers.map(
        (id) => input.overrides.find((o) => o.barberId === id)?.customPrice ?? input.basePrice
    );
    if (prices.length === 0) return { min: input.basePrice, max: input.basePrice };
    return { min: Math.min(...prices), max: Math.max(...prices) };
}
