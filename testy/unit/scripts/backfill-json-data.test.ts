import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("node:fs/promises", () => ({
  default: {
    readFile: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    salonHoliday: { upsert: vi.fn().mockResolvedValue({}) },
    timeSlotBlock: { upsert: vi.fn().mockResolvedValue({}) },
    communicationTemplate: { upsert: vi.fn().mockResolvedValue({}) },
    staffInvitation: { upsert: vi.fn().mockResolvedValue({}) },
    membershipPlan: {
      findMany: vi.fn().mockResolvedValue([
        { id: "plan_fresh", name: "Fresh" },
        { id: "plan_sharp", name: "Sharp" },
        { id: "plan_prime", name: "Prime" },
      ]),
    },
    membershipBenefitQuota: { upsert: vi.fn().mockResolvedValue({}) },
    waitlistEntry: { upsert: vi.fn().mockResolvedValue({}) },
  },
}));

import fs from "node:fs/promises";
import { prisma } from "@/lib/prisma";
import { runBackfill } from "@/prisma/scripts/backfill-json-data";

describe("Skrypt wczytujący dane konfiguracyjne z JSON do bazy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("poprawnie parsuje i wykonuje upsert dla wszystkich plików konfiguracyjnych", async () => {
    vi.mocked(fs.readFile).mockImplementation((filePath) => {
      const pathStr = String(filePath);
      if (pathStr.includes("salon-rules.json")) {
        return Promise.resolve(
          JSON.stringify({
            holidays: [{ id: "h1", date: "01-01", name: "Nowy Rok", isClosed: true }],
            blockedSlots: [
              {
                id: "b1",
                dayOfWeek: 3,
                startMinute: 600,
                endMinute: 660,
                reason: "Serwis",
                isActive: true,
              },
            ],
          })
        );
      }
      if (pathStr.includes("communication-templates.json")) {
        return Promise.resolve(
          JSON.stringify([
            { id: "tpl1", name: "Test", title: "Tytuł", message: "Wiadomość" },
          ])
        );
      }
      if (pathStr.includes("staff-invitations.json")) {
        return Promise.resolve(
          JSON.stringify([
            {
              id: "inv1",
              token: "tok123",
              email: "test@barber.pl",
              roleId: "role1",
              createdAt: "2026-10-01T00:00:00Z",
              expiresAt: "2026-10-08T00:00:00Z",
            },
          ])
        );
      }
      if (pathStr.includes("membership-quotas.json")) {
        return Promise.resolve(
          JSON.stringify({
            Fresh: {
              fullServicesCount: 1,
              refreshServicesCount: 1,
            },
          })
        );
      }
      if (pathStr.includes("waitlist.json")) {
        return Promise.resolve(JSON.stringify([]));
      }
      return Promise.reject(new Error("File not found"));
    });

    const report = await runBackfill();

    expect(report.holidays).toBe(1);
    expect(report.blockedSlots).toBe(1);
    expect(report.commTemplates).toBe(1);
    expect(report.staffInvitations).toBe(1);
    expect(report.membershipQuotas).toBe(1);
    expect(report.errors).toHaveLength(0);

    expect(prisma.salonHoliday.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.timeSlotBlock.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.communicationTemplate.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.staffInvitation.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.membershipBenefitQuota.upsert).toHaveBeenCalledTimes(1);
  });
});
