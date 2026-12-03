import { prisma } from "@/lib/prisma";
import type { BlockScope } from "@prisma/client";
import { blockAppliesTo, type BlockLike } from "./block-match";

export type { BlockScope };

export interface BlockedRangeItem {
    startMinute: number;
    endMinute: number;
    reason: string;
    scope?: BlockScope;
    title?: string;
}

export interface BlockedRangesResult {
    isHoliday: boolean;
    holidayName: string | null;
    blockedRanges: BlockedRangeItem[];
}

export interface GetBlockedRangesParams {
    dateStr: string;
    dayOfWeek: number;
    barberId?: string;
    chairNumber?: number;
}

/**
 * Sprawdza blokady czasowe (TimeSlotBlock) oraz dni wolne/święta (SalonHoliday)
 * z bazy PostgreSQL dla zadanego terminu i barbera.
 *
 * Zakresy blokad: SALON (wszyscy) i BARBER (barberIds).
 */
export async function getBlockedRangesForTarget(params: GetBlockedRangesParams): Promise<BlockedRangesResult> {
    const [holidays, blocks] = await Promise.all([
        prisma.salonHoliday.findMany({ where: { isClosed: true }, select: { date: true, name: true } }),
        prisma.timeSlotBlock.findMany({ where: { isActive: true } }),
    ]);
    return resolveBlockedRanges({ holidays, blocks, dateStr: params.dateStr, dayOfWeek: params.dayOfWeek, barberId: params.barberId });
}

export interface BlockRow extends BlockLike {
    startMinute: number;
    endMinute: number;
    isAllDay: boolean;
    reason: string | null;
    clientMessage: string | null;
    title: string;
    scope: BlockScope;
}

/** Czysta reguła blokad dnia — wspólna dla pojedynczego dnia i dla zakresów (range-availability). */
export function resolveBlockedRanges(input: {
    holidays: { date: string; name: string }[];
    blocks: BlockRow[];
    dateStr: string;
    dayOfWeek: number;
    barberId?: string;
}): BlockedRangesResult {
    const { dateStr, dayOfWeek, barberId } = input;
    const mmDd = dateStr.slice(5);

    const holiday = input.holidays.find((h) => h.date === dateStr || h.date === mmDd);
    if (holiday) {
        return {
            isHoliday: true,
            holidayName: holiday.name,
            blockedRanges: [{ startMinute: 0, endMinute: 1440, reason: holiday.name || "Dzień wolny salonu (święto)" }],
        };
    }

    const matchingBlocks = input.blocks.filter((b) => blockAppliesTo(b, { dateStr, dayOfWeek, barberId: barberId ?? "" }));

    const allDayBlock = matchingBlocks.find((b) => b.isAllDay);
    if (allDayBlock) {
        return {
            isHoliday: false,
            holidayName: null,
            blockedRanges: [
                {
                    startMinute: 0,
                    endMinute: 1440,
                    reason: allDayBlock.clientMessage || allDayBlock.reason || allDayBlock.title,
                    scope: allDayBlock.scope,
                    title: allDayBlock.title,
                },
            ],
        };
    }

    return {
        isHoliday: false,
        holidayName: null,
        blockedRanges: matchingBlocks.map((b) => ({
            startMinute: b.startMinute,
            endMinute: b.endMinute,
            reason: b.clientMessage || b.reason || b.title,
            scope: b.scope,
            title: b.title,
        })),
    };
}
