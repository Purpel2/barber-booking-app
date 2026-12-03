import type { Prisma } from "@prisma/client";

export type LateCancelOutcome = "ON_TIME" | "FORGIVEN" | "STRIKE" | "BYPASSED";

/** Czy odwołanie jest późne (mniej niż `minCancelHours` przed wizytą). */
export function isLateCancellation(startTime: Date, now: Date, minCancelHours: number): boolean {
    return startTime.getTime() - now.getTime() < minCancelHours * 3_600_000;
}

/** Czysta decyzja (podgląd w oknie potwierdzenia = wykonanie). */
export function decideLateCancel(input: { late: boolean; priorLateCancels: number; bypass: boolean }): LateCancelOutcome {
    if (!input.late) return "ON_TIME";
    if (input.priorLateCancels <= 0) return "FORGIVEN";
    return input.bypass ? "BYPASSED" : "STRIKE";
}

export interface AppliedLateCancel {
    outcome: LateCancelOutcome;
    strikeCount?: number;
    maxStrikes?: number;
    blocked?: boolean;
}

/** Zapis skutków w transakcji odwołania. Licznik odwołań po terminie rośnie przy każdym późnym odwołaniu. */
export async function applyLateCancellationPolicy(
    tx: Prisma.TransactionClient,
    params: { userId: string; late: boolean; maxStrikes: number; now: Date }
): Promise<AppliedLateCancel> {
    if (!params.late) return { outcome: "ON_TIME" };
    const user = await tx.user.findUnique({
        where: { id: params.userId },
        select: { lateCancelCount: true, noShowCount: true, noShowBypass: true, isBlocked: true },
    });
    if (!user) return { outcome: "ON_TIME" };

    const outcome = decideLateCancel({ late: true, priorLateCancels: user.lateCancelCount, bypass: user.noShowBypass });
    if (outcome !== "STRIKE") {
        await tx.user.update({ where: { id: params.userId }, data: { lateCancelCount: { increment: 1 }, lastLateCancelAt: params.now } });
        return { outcome };
    }

    const strikeCount = user.noShowCount + 1;
    const blocked = strikeCount >= params.maxStrikes;
    await tx.user.update({
        where: { id: params.userId },
        data: {
            lateCancelCount: { increment: 1 },
            lastLateCancelAt: params.now,
            noShowCount: strikeCount,
            lastNoShowAt: params.now,
            ...(blocked ? { isBlocked: true } : {}),
        },
    });
    return { outcome, strikeCount, maxStrikes: params.maxStrikes, blocked };
}

/** Komunikat dla klienta o skutkach późnego odwołania albo null, gdy odwołanie jest w terminie. */
export function lateCancelNotice(outcome: LateCancelOutcome, minCancelHours: number, maxStrikes: number): string | null {
    const h = `${minCancelHours} ${minCancelHours === 1 ? "godzinę" : minCancelHours < 5 ? "godziny" : "godzin"}`;
    if (outcome === "FORGIVEN") return `Odwołujesz później niż ${h} przed wizytą. Pierwszy raz bez konsekwencji. Kolejne takie odwołanie doliczy ostrzeżenie.`;
    if (outcome === "STRIKE") return `Odwołanie później niż ${h} przed wizytą: zostanie naliczone ostrzeżenie (przy ${maxStrikes} ostrzeżeniach rezerwacje wymagają kontaktu z salonem).`;
    if (outcome === "BYPASSED") return `Odwołujesz później niż ${h} przed wizytą. Jako zaufany klient nie dostaniesz ostrzeżenia.`;
    return null;
}
