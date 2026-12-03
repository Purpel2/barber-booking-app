import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

/**
 * Automatyczne wygaszanie porzuconych rezerwacji oczekujących na płatność online.
 * Rezerwacje ze statusem PENDING_PAYMENT, których paymentExpiresAt minął (ważność sesji Stripe z zapasem),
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
      cancellationReason: "Automatyczne wygaśnięcie: brak wpłaty online w wymaganym czasie.",
    },
  });

  if (result.count > 0) {
    await tx.subscriptionUsage.deleteMany({ where: { reservation: { status: "CANCELLED" } } });
  }

  return result.count;
}

/**
 * Zwraca warunek Prisma WHERE dla rezerwacji rzeczywiście blokujących kalendarz.
 * Uwzględnia rezerwacje potwierdzone oraz te w trakcie płatności, o ile czas na płatność jeszcze nie minął.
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
