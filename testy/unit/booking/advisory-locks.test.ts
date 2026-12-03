import { describe, it, expect, vi, beforeEach } from "vitest";
import { withAdvisoryLock } from "@/lib/db/locks";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}));

describe("withAdvisoryLock", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("wykonuje pg_advisory_xact_lock w transakcji i zwraca wynik callbacku", async () => {
    const mockTx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
    };

    vi.mocked(prisma.$transaction).mockImplementation(async (cb: unknown) => {
      return (cb as (tx: unknown) => Promise<unknown>)(mockTx);
    });

    const result = await withAdvisoryLock("slot:test:123", async (tx) => {
      expect(tx).toBe(mockTx);
      return { success: true, bookingId: "b-1" };
    });

    expect(result.success).toBe(true);
    expect(result.bookingId).toBe("b-1");
    expect(mockTx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 10000 });
  });

  it("propaguje błąd z wnętrza transakcji, powodując bezpieczny rollback", async () => {
    const mockTx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
    };

    vi.mocked(prisma.$transaction).mockImplementation(async (cb: unknown) => {
      return (cb as (tx: unknown) => Promise<unknown>)(mockTx);
    });

    await expect(
      withAdvisoryLock("slot:test:conflict", async () => {
        throw new Error("Termin został już zajęty przez innego klienta");
      })
    ).rejects.toThrow("Termin został już zajęty");
  });
});

import { barberDayLockKey, toWarsawDayKey } from "@/lib/db/locks";

describe("barberDayLockKey (kanoniczny klucz blokady)", () => {
  it("zwraca identyczny klucz dla stringa dnia i dla Date z tego samego dnia w Europe/Warsaw", () => {
    const lateEvening = new Date("2026-11-21T22:30:00.000Z");
    expect(barberDayLockKey("b1", "2026-11-21")).toBe(barberDayLockKey("b1", lateEvening));
  });

  it("przypisuje godziny po północy czasu warszawskiego do kolejnego dnia (nie dnia UTC)", () => {
    expect(toWarsawDayKey(new Date("2026-11-21T23:15:00.000Z"))).toBe("2026-11-22");
  });

  it("odrzuca nieprawidłowy format dnia i brak barberId", () => {
    expect(() => barberDayLockKey("b1", "21.11.2026")).toThrow();
    expect(() => barberDayLockKey("", "2026-11-21")).toThrow();
  });

  it("różnych barberów i różne dni nie blokuje wspólnym kluczem", () => {
    expect(barberDayLockKey("b1", "2026-11-21")).not.toBe(barberDayLockKey("b2", "2026-11-21"));
    expect(barberDayLockKey("b1", "2026-11-21")).not.toBe(barberDayLockKey("b1", "2026-11-22"));
  });
});
