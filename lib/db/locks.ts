import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { TIMEZONE } from "@/lib/time-utils";

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

const warsawDayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Normalizuje dzień do formatu YYYY-MM-DD w strefie Europe/Warsaw.
 * Przyjmuje gotowy klucz dnia ("2026-11-21") albo instancję Date (UTC) — np. startTime rezerwacji.
 */
export function toWarsawDayKey(day: string | Date): string {
  if (day instanceof Date) {
    if (Number.isNaN(day.getTime())) {
      throw new Error("toWarsawDayKey: nieprawidłowa data.");
    }
    return warsawDayFormatter.format(day);
  }
  const trimmed = day.trim();
  if (!DAY_KEY_RE.test(trimmed)) {
    throw new Error(`toWarsawDayKey: oczekiwano formatu YYYY-MM-DD, otrzymano "${day}".`);
  }
  return trimmed;
}

/**
 * JEDYNY kanoniczny klucz blokady dla grafiku barbera w danym dniu.
 * Każda ścieżka zapisu, która tworzy lub przesuwa wizytę na oś czasu barbera
 * (rezerwacja online, walk-in / telefon z panelu, reschedule, zmiana barbera, akceptacja oferty waitlist)
 * MUSI używać tego klucza — inaczej blokady się nie wykluczają i powstaje double-booking.
 *
 * Barber = Fotel (1:1), więc blokada barbera obejmuje również stanowisko.
 */
export function barberDayLockKey(barberId: string, day: string | Date): string {
  if (!barberId) {
    throw new Error("barberDayLockKey: brak barberId.");
  }
  return `barber-day:${barberId}:${toWarsawDayKey(day)}`;
}

/**
 * Zakłada blokadę barber-day wewnątrz już otwartej transakcji Prisma.
 * Używać, gdy transakcja musi wykonać pracę przed założeniem blokady (np. wygaszenie PENDING_PAYMENT).
 */
export async function acquireBarberDayLock(
  tx: Prisma.TransactionClient,
  barberId: string,
  day: string | Date
): Promise<void> {
  const key = barberDayLockKey(barberId, day);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

/**
 * Wykonuje operację biznesową wewnątrz transakcji PostgreSQL z wykorzystaniem
 * blokady doradczej (pg_advisory_xact_lock). Blokada zwalnia się przy commit/rollback.
 *
 * Do operacji na grafiku barbera używaj `withBarberDayLock` — nie buduj kluczy ręcznie.
 *
 * @param lockKey - Klucz tekstowy zasobu
 * @param callback - Funkcja wykonawcza otrzymująca klienta transakcji Prisma
 */
export async function withAdvisoryLock<T>(
  lockKey: string,
  callback: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
      return await callback(tx);
    },
    {
      timeout: 10000,
    }
  );
}

/**
 * Transakcja z kanoniczną blokadą barber-day. Serializuje wszystkie zapisy na osi czasu
 * danego barbera w danym dniu (Europe/Warsaw), niezależnie od ścieżki wywołania.
 */
export async function withBarberDayLock<T>(
  barberId: string,
  day: string | Date,
  callback: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return await withAdvisoryLock(barberDayLockKey(barberId, day), callback);
}
