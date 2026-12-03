import { prisma } from "@/lib/prisma";

export type BlockCategory = "TECHNICAL" | "TRAINING" | "RENOVATION" | "EVENT" | "INVENTORY" | "OTHER";

export interface BlockedTimeSlot {
    id: string;
    dayOfWeek?: number | null;
    daysOfWeek?: number[] | null;
    specificDate?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    isAllDay?: boolean;
    startMinute: number;
    endMinute: number;
    category?: BlockCategory;
    reason: string;
    clientMessage?: string | null;
    isActive: boolean;
}

export interface SalonHoliday {
    id: string;
    date: string;
    name: string;
    isClosed: boolean;
}

export interface SalonRulesConfig {
    blockedSlots: BlockedTimeSlot[];
    holidays: SalonHoliday[];
}

type SalonBlockRow = Awaited<ReturnType<typeof prisma.timeSlotBlock.findMany>>[number];

function toBlockedSlot(b: SalonBlockRow): BlockedTimeSlot {
    return {
        id: b.id,
        dayOfWeek: b.dayOfWeek,
        daysOfWeek: b.daysOfWeek.length > 0 ? b.daysOfWeek : null,
        specificDate: null,
        startDate: b.startDate,
        endDate: b.endDate,
        isAllDay: b.isAllDay,
        startMinute: b.startMinute,
        endMinute: b.endMinute,
        category: b.category as BlockCategory,
        reason: b.reason ?? b.title,
        clientMessage: b.clientMessage,
        isActive: b.isActive,
    };
}

/** Reguły salonu (dni wolne i blokady zakresu SALON) z tabel SalonHoliday i TimeSlotBlock. */
export async function getSalonRules(): Promise<SalonRulesConfig> {
    const [blocks, holidays] = await Promise.all([
        prisma.timeSlotBlock.findMany({ where: { scope: "SALON" }, orderBy: { createdAt: "asc" } }),
        prisma.salonHoliday.findMany({ orderBy: { date: "asc" } }),
    ]);
    return {
        blockedSlots: blocks.map(toBlockedSlot),
        holidays: holidays.map((h) => ({ id: h.id, date: h.date, name: h.name, isClosed: h.isClosed })),
    };
}

/**
 * Zapisuje pełną listę reguł salonu w jednej transakcji:
 * upsert przesłanych wierszy i usunięcie tych, które usunięto w edytorze.
 */
export async function saveSalonRules(config: SalonRulesConfig): Promise<boolean> {
    try {
        const holidays = config.holidays ?? [];
        const blocks = config.blockedSlots ?? [];
        await prisma.$transaction([
            prisma.salonHoliday.deleteMany({ where: { id: { notIn: holidays.map((h) => h.id) } } }),
            prisma.timeSlotBlock.deleteMany({ where: { scope: "SALON", id: { notIn: blocks.map((b) => b.id) } } }),
            ...holidays.map((h) =>
                prisma.salonHoliday.upsert({
                    where: { id: h.id },
                    create: { id: h.id, date: h.date, name: h.name, isClosed: h.isClosed ?? true },
                    update: { date: h.date, name: h.name, isClosed: h.isClosed ?? true },
                })
            ),
            ...blocks.map((b) => {
                const data = {
                    title: b.reason || "Przerwa techniczna",
                    category: b.category || "TECHNICAL",
                    startDate: b.startDate || b.specificDate || null,
                    endDate: b.endDate || b.startDate || b.specificDate || null,
                    startMinute: b.startMinute,
                    endMinute: b.endMinute,
                    isAllDay: b.isAllDay ?? false,
                    isRecurring: !b.startDate && !b.specificDate,
                    daysOfWeek: b.daysOfWeek || (b.dayOfWeek ? [b.dayOfWeek] : []),
                    dayOfWeek: b.dayOfWeek ?? null,
                    reason: b.reason,
                    clientMessage: b.clientMessage || null,
                    isActive: b.isActive ?? true,
                };
                return prisma.timeSlotBlock.upsert({
                    where: { id: b.id },
                    create: { id: b.id, scope: "SALON", ...data },
                    update: data,
                });
            }),
        ]);
        return true;
    } catch (err) {
        console.error("Błąd zapisu reguł salonu:", err);
        return false;
    }
}
