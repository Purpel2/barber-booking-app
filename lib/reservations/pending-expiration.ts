import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

/**
 * Automatyczne wygaszanie porzuconych rezerwacji oczekujących na płatność online.
 * Rezerwacje ze statusem PENDING_PAYMENT, których paymentExpiresAt minął (domyślnie 15 min),
 * zostają oznaczone jako CANCELLED, aby natychmiast odblokować termin w kalendarzu.
 */
export async function expirePendingReservations(
  tx: Prisma.TransactionClient | typeof prisma = prisma
): Promise<number> {
  const now = new Date();

  const result = await tx.reservation.updateMany({
    where: {
      status: "PENDING_PAYMENT",
      paymentExpiresAt: {
        lte: now,
      },
    },
    data: {
      status: "CANCELLED",
      cancellationReason: "Automatyczne wygaśnięcie: brak wpłaty online w wymaganym oknie czasowym (15 min).",
    },
  });

  if (result.count > 0) {
    await tx.subscriptionUsage.deleteMany({ where: { reservation: { status: "CANCELLED" } } });
  }

  return result.count;
}

/**
 * Zwraca warunek Prisma WHERE dla rezerwacji rzeczywiście blokujących kalendarz.
 * Uwzględnia rezerwacje potwierdzone oraz te w trakcie płatności, o ile ich okno 15 min jeszcze nie minęło.
 */
export function getActiveReservationBlockCondition(now = new Date()): Prisma.ReservationWhereInput {
  return {
    OR: [
      {
        status: {
          in: ["CONFIRMED", "IN_PROGRESS", "COMPLETED"],
        },
      },
      {
        status: "PENDING_PAYMENT",
        paymentExpiresAt: {
          gt: now,
        },
      },
    ],
  };
}
