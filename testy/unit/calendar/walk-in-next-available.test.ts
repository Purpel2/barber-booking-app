import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { findNextAvailableBarbersAction, createWalkInAction } from "@/app/admin/calendar/walk-in-actions";
import { prisma } from "@/lib/prisma";
import * as permissions from "@/lib/auth/permissions";
import { getBarberDayAvailabilityAction } from "@/app/admin/calendar/reschedule-actions";
import { createManualAppointment } from "@/app/admin/calendar/actions";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        promotion: { findMany: vi.fn().mockResolvedValue([]) },
        barber: { findMany: vi.fn() },
        service: { findMany: vi.fn() },
    },
}));

vi.mock("@/app/admin/calendar/reschedule-actions", () => ({
    getBarberDayAvailabilityAction: vi.fn(),
}));

vi.mock("@/app/admin/calendar/actions", () => ({
    createManualAppointment: vi.fn(),
}));

function slot(minute: number, canFit: boolean) {
    const h = String(Math.floor(minute / 60)).padStart(2, "0");
    const m = String(minute % 60).padStart(2, "0");
    return { time: `${h}:${m}`, minute, status: canFit ? "AVAILABLE" : "OCCUPIED", canFit };
}

describe("Walk-in: najbliższy wolny barber", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-11-21T09:02:00.000Z"));
        vi.spyOn(permissions, "assertPermission").mockResolvedValue({ id: "desk-1" } as never);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("sortuje barberów po czasie oczekiwania i pomija tych, którzy nie wykonują usługi", async () => {
        vi.mocked(prisma.barber.findMany).mockResolvedValue([
            { id: "b-anna", name: "Anna", imageUrl: "" },
            { id: "b-kuba", name: "Kuba", imageUrl: "" },
            { id: "b-ola", name: "Ola", imageUrl: "" },
        ] as never);
        vi.mocked(prisma.service.findMany).mockResolvedValue([
            {
                id: "svc-fade",
                duration: 30,
                bufferTime: 0,
                price: 90,
                barbers: [{ id: "b-anna" }, { id: "b-kuba" }],
                barberOverrides: [{ barberId: "b-kuba", customDuration: 45, customBuffer: 0, customPrice: 110 }],
            },
        ] as never);

        vi.mocked(getBarberDayAvailabilityAction).mockImplementation(async ({ barberId }) => {
            const slots =
                barberId === "b-anna"
                    ? [slot(600, false), slot(615, false), slot(630, true)]
                    : [slot(600, true), slot(615, true)];
            return { slots, isDayOff: false, isHoliday: false } as never;
        });

        const res = await findNextAvailableBarbersAction(["svc-fade"]);

        expect(res.error).toBeUndefined();
        expect(res.data?.date).toBe("2026-11-21");
        expect(res.data?.candidates.map((c) => c.barberId)).toEqual(["b-kuba", "b-anna"]);
        expect(res.data?.candidates[0]).toMatchObject({ startTime: "10:00", waitMinutes: 0, durationMinutes: 45, totalPrice: 110 });
        expect(res.data?.candidates[1]).toMatchObject({ startTime: "10:30", waitMinutes: 28, durationMinutes: 30 });
        expect(res.data?.unavailable).toEqual([
            { barberId: "b-ola", barberName: "Ola", reason: "Nie wykonuje wybranych usług" },
        ]);
        expect(getBarberDayAvailabilityAction).toHaveBeenCalledWith(
            expect.objectContaining({ barberId: "b-kuba", dateStr: "2026-11-21", durationMinutes: 45 })
        );
    });

    it("wymaga co najmniej jednej usługi", async () => {
        const res = await findNextAvailableBarbersAction([]);
        expect(res.error).toBe("Wybierz co najmniej jedną usługę.");
    });

    it("createWalkInAction zapisuje gościa przez createManualAppointment (blokada barber-day, WALK_IN)", async () => {
        vi.mocked(createManualAppointment).mockResolvedValue({ success: true, reservationId: "res-walk" });

        const res = await createWalkInAction({
            barberId: "b-kuba",
            time: "10:00",
            serviceIds: ["svc-fade", "svc-fade"],
            name: " Marek ",
            phone: "",
        });

        expect(res).toEqual({ success: true, reservationId: "res-walk" });
        expect(createManualAppointment).toHaveBeenCalledWith(
            expect.objectContaining({
                date: "2026-11-21",
                time: "10:00",
                barberId: "b-kuba",
                serviceIds: ["svc-fade"],
                customerType: "guest",
                guestCustomer: { name: "Marek", phone: undefined },
                source: "WALK_IN",
                isPaid: false,
            })
        );
    });
});
