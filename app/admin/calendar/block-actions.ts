"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { revalidatePath } from "next/cache";
import type { BlockScope } from "@prisma/client";
import { detectBlockCollisions } from "@/lib/calendar/collision-detector";

export interface CreateTimeSlotBlockInput {
    title: string;
    category?: string;
    scope: BlockScope;
    barberIds?: string[];
    startDate?: string | null;
    endDate?: string | null;
    startMinute?: number;
    endMinute?: number;
    isAllDay?: boolean;
    isRecurring?: boolean;
    daysOfWeek?: number[];
    reason?: string | null;
    clientMessage?: string | null;
}

/**
 * Tworzy nową blokadę czasową per salon / barber / fotel z wykrywaniem kolizji.
 */
export async function createTimeSlotBlockAction(
    input: CreateTimeSlotBlockInput,
    options?: { forceIgnoreCollisions?: boolean }
) {
    const adminUser = await assertPermission("MANAGE_SCHEDULES");

    if (!input.title || input.title.trim().length === 0) {
        return { error: "Tytuł blokady jest wymagany." };
    }

    if (!options?.forceIgnoreCollisions) {
        const collisions = await detectBlockCollisions({
            scope: input.scope,
            barberIds: input.barberIds,
            startDate: input.startDate,
            endDate: input.endDate,
            startMinute: input.startMinute,
            endMinute: input.endMinute,
            isAllDay: input.isAllDay,
            daysOfWeek: input.daysOfWeek,
        });

        if (collisions.hasCollisions) {
            return {
                collisionError: true,
                collisionsCount: collisions.collisionsCount,
                collidingReservations: collisions.collidingReservations,
                message: `Wykryto kolizję z ${collisions.collisionsCount} istniejącymi wizytami klientów. Wymagane potwierdzenie.`,
            };
        }
    }

    try {
        const newBlock = await prisma.timeSlotBlock.create({
            data: {
                title: input.title.trim(),
                category: input.category || "TECHNICAL",
                scope: input.scope,
                barberIds: input.barberIds || [],
                startDate: input.startDate || null,
                endDate: input.endDate || input.startDate || null,
                startMinute: input.isAllDay ? 0 : (input.startMinute ?? 0),
                endMinute: input.isAllDay ? 1440 : (input.endMinute ?? 1440),
                isAllDay: input.isAllDay ?? false,
                isRecurring: input.isRecurring ?? (!input.startDate),
                daysOfWeek: input.daysOfWeek || [],
                reason: input.reason?.trim() || null,
                clientMessage: input.clientMessage?.trim() || null,
                isActive: true,
            },
        });

        await prisma.auditLog.create({
            data: {
                userId: adminUser.id,
                action: "CREATE_TIME_SLOT_BLOCK",
                entity: "TimeSlotBlock",
                entityId: newBlock.id,
                newValues: {
                    title: newBlock.title,
                    scope: newBlock.scope,
                    barberIds: newBlock.barberIds,
                    startDate: newBlock.startDate,
                    endDate: newBlock.endDate,
                },
                reason: input.reason || "Dodanie blokady czasowej stanowiska/salonu",
            },
        });

        revalidatePath("/admin/calendar");
        revalidatePath("/admin/settings");
        revalidatePath("/reservations");

        return { success: true, blockId: newBlock.id };
    } catch (error) {
        console.error("Błąd podczas tworzenia blokady czasowej:", error);
        return { error: "Wystąpił błąd podczas zapisywania blokady czasowej." };
    }
}

