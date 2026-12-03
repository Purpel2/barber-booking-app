import { describe, it, expect } from "vitest";
import type {
  Chair,
  Segment,
  CashShiftClose,
  ClientBarberRestriction,
  BarberCommissionRate,
} from "@prisma/client";

describe("Modele bazowe: weryfikacja typów", () => {
  it("posiada poprawne typy dla modelu Chair", () => {
    const mockChair: Chair = {
      id: "chair_1",
      number: 1,
      name: "Fotel 1 (Główny)",
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    expect(mockChair.number).toBe(1);
    expect(mockChair.name).toContain("Fotel 1");
  });

  it("posiada poprawne typy dla modelu Segment (FilterBuilder JSON)", () => {
    const mockSegment: Segment = {
      id: "seg_vip",
      name: "Klienci VIP",
      description: "Klienci z ponad 5 wizytami",
      filterJson: { conjunction: "AND", conditions: [] },
      createdById: "admin_user",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    expect(mockSegment.name).toBe("Klienci VIP");
    expect(mockSegment.filterJson).toBeDefined();
  });

  it("posiada poprawne typy dla rozliczenia zmiany kasetki CashShiftClose", () => {
    const mockShift: CashShiftClose = {
      id: "shift_1",
      closedByUserId: "user_owner",
      openingCash: 200 as unknown as CashShiftClose["openingCash"],
      expectedCash: 1250 as unknown as CashShiftClose["expectedCash"],
      actualCash: 1250 as unknown as CashShiftClose["actualCash"],
      difference: 0 as unknown as CashShiftClose["difference"],
      notes: "Stan gotówki zgodny z raportem fiskalnym",
      closedAt: new Date(),
    };

    expect(mockShift.closedByUserId).toBe("user_owner");
    expect(mockShift.notes).toContain("zgodny");
  });

  it("posiada poprawne typy dla reguły ograniczenia ClientBarberRestriction", () => {
    const mockRestriction: ClientBarberRestriction = {
      id: "restr_1",
      userId: "user_client_1",
      barberId: "barber_1",
      reason: "Klient zgłosił prośbę o innego specjalistę",
      createdById: "admin_1",
      createdAt: new Date(),
    };

    expect(mockRestriction.barberId).toBe("barber_1");
    expect(mockRestriction.userId).toBe("user_client_1");
  });

  it("posiada poprawne typy dla stawek prowizji BarberCommissionRate", () => {
    const mockCommission: BarberCommissionRate = {
      id: "comm_1",
      barberId: "barber_1",
      serviceCommissionPercent: 45 as unknown as BarberCommissionRate["serviceCommissionPercent"],
      productCommissionPercent: 12 as unknown as BarberCommissionRate["productCommissionPercent"],
      effectiveFrom: new Date(),
      notes: "Podwyżka prowizji po awansie na Master Barber",
      createdAt: new Date(),
    };

    expect(mockCommission.barberId).toBe("barber_1");
  });
});
