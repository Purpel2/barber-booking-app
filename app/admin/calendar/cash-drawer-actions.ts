"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { assertPermission } from "@/lib/auth/permissions";
import { hasPermission } from "@/lib/auth/has-permission";
import { closeCashShift, getCashShiftSnapshot, getShiftTipsByBarber } from "@/lib/finance/cash-drawer";
import type { BarberTips } from "@/lib/finance/tips";

export interface FrontDeskCashDrawerStatus {
    shiftStartedAt: string;
    cashPaymentsCount: number;
    canViewExpected: boolean;
    openingCash?: number;
    cashCollected?: number;
    expectedCash?: number;
    cardCollected?: number;
    lastClose: { closedAt: string; closedByName: string; difference?: number } | null;
    tipsByBarber: BarberTips[];
}

export interface FrontDeskCloseResult {
    success?: boolean;
    error?: string;
    closedAt?: string;
    difference?: number;
    expectedCash?: number;
}

/**
 * Stan bieżącej zmiany kasowej dla recepcji (kalendarz / kasa POS).
 * Uprawnienie MANAGE_APPOINTMENTS – tak jak rozliczanie wizyt. Kwoty oczekiwane wymagają VIEW_FINANCES.
 */
export async function getFrontDeskCashDrawerAction(): Promise<FrontDeskCashDrawerStatus> {
    const user = await assertPermission("MANAGE_APPOINTMENTS");
    const canViewExpected = hasPermission(user, "VIEW_FINANCES");
    const snapshot = await getCashShiftSnapshot();
    const tips = await getShiftTipsByBarber(snapshot.shiftStartedAt);
    const cardLines = canViewExpected
        ? await prisma.transactionPayment.findMany({
              where: { method: { in: ["CARD", "BLIK"] }, transaction: { paymentMethod: "ON_SITE", createdAt: { gt: snapshot.shiftStartedAt } } },
              select: { amount: true },
          })
        : [];

    return {
        shiftStartedAt: snapshot.shiftStartedAt.toISOString(),
        cashPaymentsCount: snapshot.cashPaymentsCount,
        canViewExpected,
        tipsByBarber: tips,
        ...(canViewExpected
            ? {
                  openingCash: snapshot.openingCash,
                  cashCollected: snapshot.cashCollected,
                  expectedCash: snapshot.expectedCash,
                  cardCollected: Math.round(cardLines.reduce((acc, l) => acc + Number(l.amount), 0) * 100) / 100,
              }
            : {}),
        lastClose: snapshot.lastClose
            ? {
                  closedAt: snapshot.lastClose.closedAt.toISOString(),
                  closedByName: snapshot.lastClose.closedByName,
                  ...(canViewExpected ? { difference: snapshot.lastClose.difference } : {}),
              }
            : null,
    };
}

/**
 * Zamknięcie zmiany przez recepcję: wpisuje się wyłącznie policzoną gotówkę (blind count).
 * Gotówka początkowa = wynik poprzedniego zamknięcia; nadpisanie możliwe tylko w Raportach.
 */
export async function closeFrontDeskShiftAction(payload: { countedCash: number; notes?: string }): Promise<FrontDeskCloseResult> {
    const user = await assertPermission("MANAGE_APPOINTMENTS");

    try {
        const result = await closeCashShift({
            closedByUserId: user.id,
            countedCash: payload.countedCash,
            notes: payload.notes,
            source: "FRONT_DESK",
        });

        revalidatePath("/admin/calendar");
        revalidatePath("/admin/reports");
        revalidatePath("/admin/transactions");

        const canViewExpected = hasPermission(user, "VIEW_FINANCES");
        return {
            success: true,
            closedAt: result.closedAt,
            ...(canViewExpected ? { difference: result.difference, expectedCash: result.expectedCash } : {}),
        };
    } catch (error) {
        console.error("Błąd zamykania zmiany kasowej (recepcja):", error);
        return { error: error instanceof Error ? error.message : "Nie udało się zamknąć zmiany kasowej." };
    }
}
