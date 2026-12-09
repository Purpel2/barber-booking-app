import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { warsawVisitLabel } from "@/lib/notifications/notify-user";

/**
 * Powiadomienie klienta o zwolnieniu terminu nieopłaconej rezerwacji.
 * @param r - Klient i termin wizyty.
 */
export function unpaidCancellationNotice(r: { userId: string; startTime: Date }) {
  return {
    userId: r.userId,
    title: "Rezerwacja anulowana: brak płatności",
    message: `Wizyta ${warsawVisitLabel(r.startTime)} nie została opłacona w wymaganym czasie, więc termin zwolniliśmy. Możesz zarezerwować go ponownie, jeśli jest wolny.`,
    type: "CANCELLATION" as const,
    linkUrl: "/reservations",
  };
}

/**
 * Automatyczne wygaszanie porzuconych rezerwacji oczekujących na płatność online.
 * Rezerwacje ze statusem PENDING_PAYMENT, których paymentExpiresAt minął (ważność sesji Stripe z zapasem),
 * zostają oznaczone jako CANCELLED, aby natychmiast odblokować termin w kalendarzu.
 */
export async function expirePendingReservations(
  tx: Prisma.TransactionClient | typeof prisma = prisma
): Promise<number> {
  const now = new Date();

  const expired = await tx.reservation.findMany({
    where: { status: "PENDING_PAYMENT", paymentExpiresAt: { lte: now } },
    select: { id: true, userId: true, startTime: true },
  });
  if (expired.length === 0) return 0;

  const result = await tx.reservation.updateMany({
    where: {
      id: { in: expired.map((r) => r.id) },
      status: "PENDING_PAYMENT",
    },
    data: {
      status: "CANCELLED",
      cancellationReason: "Automatyczne wygaśnięcie: brak wpłaty online w wymaganym czasie.",
    },
  });

  if (result.count > 0) {
    await tx.subscriptionUsage.deleteMany({ where: { reservation: { status: "CANCELLED" } } });
    await tx.notification.createMany({ data: expired.map(unpaidCancellationNotice) });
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
