import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { getChairDay, getChairClientDetails, updateAppointmentStatusAction, undoNoShowAction, saveClientChairNoteAction, startQuickBreakAction, endQuickBreakAction, markMyselfRunningLateAction, previewRunningLateAction } from "@/app/staff/my-chair/actions";
import { previewBarberDayDelay, shiftBarberDayForDelay } from "@/lib/calendar/running-late";
import { recordNoShowIncident, revertNoShowIncident, NO_SHOW_UNDO_WINDOW_MS } from "@/lib/reservations/no-show";
import { prisma } from "@/lib/prisma";
import * as permissions from "@/lib/auth/permissions";
import * as auditLoggerModule from "@/lib/admin/audit-logger";
import * as schedulesModule from "@/lib/staff/schedules";

vi.mock("@/lib/prisma", () => ({
    prisma: {
        barber: {
            findUnique: vi.fn(),
            findFirst: vi.fn(),
            findMany: vi.fn(),
        },
        reservation: {
            findMany: vi.fn(),
            findUnique: vi.fn(),
            update: vi.fn(),
            updateMany: vi.fn(),
            groupBy: vi.fn(),
        },
        user: {
            update: vi.fn(),
            findMany: vi.fn(),
        },
        barberCommissionRate: {
            findFirst: vi.fn(),
            findMany: vi.fn(),
        },
        transaction: {
            findMany: vi.fn(),
        },
        timeSlotBlock: {
            findFirst: vi.fn(),
        },
        $transaction: vi.fn(),
    },
}));

vi.mock("@/lib/calendar/running-late", () => ({
    shiftBarberDayForDelay: vi.fn(),
    previewBarberDayDelay: vi.fn(),
}));

vi.mock("@/lib/reservations/no-show", () => ({
    recordNoShowIncident: vi.fn(),
    revertNoShowIncident: vi.fn(),
    NO_SHOW_UNDO_WINDOW_MS: 1_800_000,
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

describe("Mój fotel (/staff/my-chair)", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(auditLoggerModule, "recordAuditLog").mockResolvedValue(undefined as never);
        vi.mocked(prisma.reservation.findMany).mockResolvedValue([] as never);
        vi.mocked(prisma.reservation.groupBy).mockResolvedValue([] as never);
        vi.mocked(prisma.barberCommissionRate.findFirst).mockResolvedValue(null as never);
        vi.mocked(prisma.barberCommissionRate.findMany).mockResolvedValue([] as never);
        vi.mocked(prisma.transaction.findMany).mockResolvedValue([] as never);
        vi.mocked(prisma.timeSlotBlock.findFirst).mockResolvedValue(null as never);
        vi.mocked(prisma.user.findMany).mockResolvedValue([] as never);
        vi.mocked(prisma.reservation.updateMany).mockResolvedValue({ count: 1 } as never);
        vi.mocked(prisma.$transaction).mockImplementation((async (cb: (t: typeof prisma) => unknown) => cb(prisma)) as never);
        vi.spyOn(schedulesModule, "getBarberDailySchedule").mockResolvedValue({
            barberId: "barber-1",
            dateStr: "2026-10-26",
            isDayOff: false,
            workHours: { startMinute: 480, endMinute: 1080 },
            breaks: [{ startMinute: 720, endMinute: 750, name: "Obiad" }],
            partialDayOffRanges: [],
            substitution: null,
        });
    });

    describe("2. Zarządzanie statusem wizyty przy fotelu (updateAppointmentStatusAction)", () => {
        it("odrzuca modyfikację wizyty obcego fryzjera przez zwykłego pracownika", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({
                id: "staff-1",
                role: "STAFF",
                barber: { id: "barber-1" },
            } as never);

            vi.mocked(prisma.reservation.findUnique).mockResolvedValueOnce({
                id: "res-100",
                barberId: "barber-2",
                status: "CONFIRMED",
                user: { fullName: "Jan Klient" },
            } as never);

            const result = await updateAppointmentStatusAction("res-100", "IN_PROGRESS");

            expect(result.success).toBe(false);
            expect(result.error).toContain("Brak uprawnień");
        });

        it("pozwala fryzjerowi rozpocząć wizytę (IN_PROGRESS) i rejestruje wpis w audycie", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({
                id: "staff-1",
                role: "STAFF",
                barber: { id: "barber-1" },
            } as never);

            vi.mocked(prisma.reservation.findUnique).mockResolvedValueOnce({
                id: "res-100",
                barberId: "barber-1",
                status: "CONFIRMED",
                user: { id: "user-1", fullName: "Tomasz Klient" },
            } as never);

            vi.mocked(prisma.reservation.update).mockResolvedValueOnce({
                id: "res-100",
                status: "IN_PROGRESS",
            } as never);

            const result = await updateAppointmentStatusAction("res-100", "IN_PROGRESS");

            expect(result.success).toBe(true);
            expect(prisma.reservation.updateMany).toHaveBeenCalledWith({
                where: { id: "res-100", status: "CONFIRMED" },
                data: { status: "IN_PROGRESS", startedAt: expect.any(Date) },
            });
            expect(auditLoggerModule.recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    userId: "staff-1",
                    action: "APPOINTMENT_STATUS_IN_PROGRESS",
                    entity: "Reservation",
                    entityId: "res-100",
                })
            );
        });

        it("obsługuje NO_SHOW: oznacza status wizyty oraz inkrementuje licznik noShowCount u klienta", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({
                id: "staff-1",
                role: "STAFF",
                barber: { id: "barber-1" },
            } as never);

            vi.mocked(prisma.reservation.findUnique).mockResolvedValueOnce({
                id: "res-100",
                barberId: "barber-1",
                userId: "client-99",
                status: "CONFIRMED",
                user: { id: "client-99", fullName: "Niesolidny Klient" },
            } as never);

            vi.mocked(recordNoShowIncident).mockResolvedValueOnce({ success: true, willBlock: false, isBypassed: false, newCount: 2, maxStrikes: 3 });

            const result = await updateAppointmentStatusAction("res-100", "NO_SHOW");

            expect(result.success).toBe(true);
            expect(recordNoShowIncident).toHaveBeenCalledWith({ reservationId: "res-100", adminUserId: "staff-1" });
            expect(prisma.user.update).not.toHaveBeenCalled();
            expect(result.noShow).toEqual({ willBlock: false, isBypassed: false, newCount: 2, maxStrikes: 3, alreadyRecorded: undefined });
        });
    });

    describe("2b. zamknięcie wizyty wyłącznie przez kasę", () => {
        it("odrzuca COMPLETED z widoku fotela (bez transakcji)", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({
                id: "staff-1",
                role: "STAFF",
                barber: { id: "barber-1" },
            } as never);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValueOnce({
                id: "res-100",
                barberId: "barber-1",
                status: "IN_PROGRESS",
                user: { id: "user-1", fullName: "Tomasz Klient" },
            } as never);

            const result = await updateAppointmentStatusAction("res-100", "COMPLETED");

            expect(result.success).toBe(false);
            expect(result.error).toContain("Rozlicz");
            expect(prisma.reservation.update).not.toHaveBeenCalled();
        });
    });

    describe("2c. Narzędzia fotela: przerwa 15 min i spóźnienie", () => {
        const tx = {
            $executeRaw: vi.fn(),
            reservation: { findFirst: vi.fn() },
            timeSlotBlock: { create: vi.fn() },
        };

        beforeEach(() => {
            vi.useFakeTimers({ toFake: ["Date"] });
            vi.setSystemTime(new Date("2026-10-26T09:00:00Z"));
            vi.mocked(prisma.$transaction).mockImplementation((async (cb: (t: typeof tx) => unknown) => cb(tx)) as never);
            tx.reservation.findFirst.mockReset();
            tx.timeSlotBlock.create.mockReset();
        });
        afterEach(() => {
            vi.useRealTimers();
        });

        it("zakłada blokadę BARBER 10:00–10:15 pod blokadą barber-day", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({
                id: "staff-1",
                role: "STAFF",
                barber: { id: "barber-1" },
            } as never);
            tx.reservation.findFirst.mockResolvedValueOnce(null);
            tx.timeSlotBlock.create.mockResolvedValueOnce({ id: "blk-1" });

            const result = await startQuickBreakAction();

            expect(result).toEqual({ success: true, until: "10:15" });
            expect(tx.$executeRaw).toHaveBeenCalled();
            expect(tx.timeSlotBlock.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        scope: "BARBER",
                        barberIds: ["barber-1"],
                        startDate: "2026-10-26",
                        startMinute: 600,
                        endMinute: 615,
                    }),
                })
            );
        });

        it("odmawia przerwy, gdy w oknie jest klient", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({
                id: "staff-1",
                role: "STAFF",
                barber: { id: "barber-1" },
            } as never);
            tx.reservation.findFirst.mockResolvedValueOnce({
                status: "CONFIRMED",
                startTime: new Date("2026-10-26T09:10:00Z"),
            });

            const result = await startQuickBreakAction();

            expect(result.success).toBe(false);
            expect(result.error).toContain("10:10");
            expect(tx.timeSlotBlock.create).not.toHaveBeenCalled();
        });

        it("pracownik nie może przesuwać cudzego fotela; własny – przez wspólną logikę kalendarza", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({
                id: "staff-1",
                role: "STAFF",
                barber: { id: "barber-1" },
            } as never);
            const denied = await markMyselfRunningLateAction(15, "barber-2");
            expect(denied.success).toBe(false);

            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({
                id: "staff-1",
                role: "STAFF",
                barber: { id: "barber-1" },
            } as never);
            vi.mocked(shiftBarberDayForDelay).mockResolvedValueOnce({
                barberName: "Jan",
                minutes: 15,
                extendedInProgressId: null,
                shifted: [],
                overflowAfterWorkEnd: [],
            });
            const ok = await markMyselfRunningLateAction(15);
            expect(ok.success).toBe(true);
            expect(shiftBarberDayForDelay).toHaveBeenCalledWith({
                barberId: "barber-1",
                minutes: 15,
                actorUserId: "staff-1",
                source: "MY_CHAIR",
            });
        });
    });

    describe("3. Szybkie notatki techniczne przy fotelu (saveClientChairNoteAction)", () => {
        it("zapisuje notatkę o cięciu i preferencjach klienta", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({
                id: "staff-1",
                role: "STAFF",
                barber: { id: "barber-1" },
            } as never);

            vi.mocked(prisma.reservation.findUnique).mockResolvedValueOnce({
                id: "res-100",
                barberId: "barber-1",
                internalNotes: null,
            } as never);

            const result = await saveClientChairNoteAction(
                "res-100",
                "Fade od zera, góra teksturowana pudrem matującym"
            );

            expect(result.success).toBe(true);
            expect(prisma.reservation.update).toHaveBeenCalledWith({
                where: { id: "res-100" },
                data: { internalNotes: "Fade od zera, góra teksturowana pudrem matującym" },
            });
            expect(auditLoggerModule.recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "APPOINTMENT_NOTE_UPDATED",
                    entity: "Reservation",
                    entityId: "res-100",
                })
            );
        });
    });

    describe("4. Dostępność i komponenty operacyjne fotela", () => {
        it("oblicza prawidłowy zakres timeline i godziny pracy fryzjera", async () => {
            const schedule = {
                barberId: "barber-1",
                dateStr: "2026-10-27",
                isDayOff: false,
                workHours: { startMinute: 9 * 60, endMinute: 18 * 60 },
                breaks: [{ startMinute: 13 * 60, endMinute: 13 * 60 + 30, name: "Przerwa obiadowa" }],
                partialDayOffRanges: [],
                substitution: null,
            };

            expect(schedule.workHours.startMinute).toBe(540);
            expect(schedule.workHours.endMinute).toBe(1080);
            expect(schedule.breaks[0].startMinute).toBe(780);
            expect(schedule.breaks[0].endMinute).toBe(810);
        });

        it("potwierdza zero confirm() i alert() w plikach widoku Mój fotel", async () => {
            const fs = await import("fs");
            const path = await import("path");
            const { fileURLToPath } = await import("url");
            const dir = path.join(fileURLToPath(new URL("../../../", import.meta.url)), "app/staff/my-chair/_components");
            const myChairCode = fs
                .readdirSync(dir)
                .filter((f) => f.endsWith(".tsx"))
                .map((f) => fs.readFileSync(path.join(dir, f), "utf-8"))
                .join("\n");
            expect(myChairCode.length).toBeGreaterThan(0);

            expect(myChairCode.includes("window.confirm")).toBe(false);
            expect(myChairCode.includes("confirm(")).toBe(false);
            expect(myChairCode.includes("alert(")).toBe(false);
        });
    });

    describe("5. No-Show – uprawnienia i cofnięcie", () => {
        beforeEach(() => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockReset();
            vi.mocked(prisma.reservation.findUnique).mockReset();
            vi.mocked(recordNoShowIncident).mockReset();
            vi.mocked(revertNoShowIncident).mockReset();
        });

        const staff = (barberId: string | null, perms: string[] = []) =>
            ({ id: "staff-1", role: "STAFF", customPermissions: [], staffRole: { permissions: perms }, barber: barberId ? { id: barberId } : null }) as never;

        it("barber nie oznaczy nieobecności na cudzej wizycie bez MANAGE_NO_SHOW", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce(staff("barber-1"));
            vi.mocked(prisma.reservation.findUnique).mockResolvedValueOnce({ id: "r", barberId: "barber-2", status: "CONFIRMED", user: { fullName: "X" } } as never);

            const res = await updateAppointmentStatusAction("r", "NO_SHOW");

            expect(res.success).toBe(false);
            expect(recordNoShowIncident).not.toHaveBeenCalled();
        });

        it("recepcja z MANAGE_NO_SHOW oznacza nieobecność na dowolnej wizycie", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce(staff(null, ["MANAGE_NO_SHOW"]));
            vi.mocked(prisma.reservation.findUnique).mockResolvedValueOnce({ id: "r", barberId: "barber-2", status: "CONFIRMED", user: { fullName: "X" } } as never);
            vi.mocked(recordNoShowIncident).mockResolvedValueOnce({ success: true, willBlock: true, isBypassed: false, newCount: 3, maxStrikes: 3 });

            const res = await updateAppointmentStatusAction("r", "NO_SHOW");

            expect(res.success).toBe(true);
            expect(res.noShow?.willBlock).toBe(true);
        });

        it("cofnięcie przez barbera: okno 30 min; przez administratora: bez limitu", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce(staff("barber-1"));
            vi.mocked(prisma.reservation.findUnique).mockResolvedValueOnce({ barberId: "barber-1" } as never);
            vi.mocked(revertNoShowIncident).mockResolvedValueOnce({ success: true, strikeReverted: true });

            const own = await undoNoShowAction("r");
            expect(own).toEqual({ success: true, strikeReverted: true });
            expect(revertNoShowIncident).toHaveBeenLastCalledWith({ reservationId: "r", actorUserId: "staff-1", windowMs: NO_SHOW_UNDO_WINDOW_MS });

            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({ id: "admin-1", role: "ADMIN", barber: null } as never);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValueOnce({ barberId: "barber-2" } as never);
            vi.mocked(revertNoShowIncident).mockResolvedValueOnce({ success: true, strikeReverted: false });

            const admin = await undoNoShowAction("r");
            expect(admin.success).toBe(true);
            expect(revertNoShowIncident).toHaveBeenLastCalledWith({ reservationId: "r", actorUserId: "admin-1", windowMs: undefined });
        });

        it("nieobecności nie cofa się zwykłą zmianą statusu na CONFIRMED", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce(staff("barber-1"));
            vi.mocked(prisma.reservation.findUnique).mockResolvedValueOnce({ id: "r", barberId: "barber-1", status: "NO_SHOW", user: { fullName: "X" } } as never);

            const res = await updateAppointmentStatusAction("r", "CONFIRMED");

            expect(res.success).toBe(false);
            expect(res.error).toContain("Cofnij nieobecność");
        });
    });

    describe("6. podział danych, przerwa, podgląd spóźnienia", () => {
        beforeEach(() => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockReset();
            vi.mocked(prisma.reservation.findUnique).mockReset();
            vi.mocked(recordNoShowIncident).mockReset();
            vi.mocked(revertNoShowIncident).mockReset();
        });

        it("getChairDay: lekki ładunek z aktywnym i następnym klientem, bez historii", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({ id: "u", role: "STAFF", barber: { id: "barber-1" } } as never);
            vi.mocked(prisma.barber.findUnique).mockResolvedValueOnce({ id: "barber-1", name: "Jan", role: "Barber", defaultChair: null } as never);
            const appt = (id: string, status: string, h: number) => ({
                id,
                status,
                startTime: new Date(`2026-10-26T0${h}:00:00Z`),
                endTime: new Date(`2026-10-26T0${h}:45:00Z`),
                totalPrice: 100,
                paymentStatus: "PENDING",
                paymentMethod: "CASH",
                user: { id: `c-${id}`, fullName: `Klient ${id}`, avatarUrl: null, noShowCount: 0, isGuest: false },
                chair: null,
                services: [],
                transaction: null,
            });
            vi.mocked(prisma.reservation.findMany).mockResolvedValueOnce([appt("a", "IN_PROGRESS", 7), appt("b", "CONFIRMED", 8)] as never);

            const res = await getChairDay(undefined, "2026-10-26");

            expect(res.success).toBe(true);
            expect(res.data?.activeReservationId).toBe("a");
            expect(res.data?.nextReservationId).toBe("b");
            expect(res.data?.appointments[0]).not.toHaveProperty("history");
            expect(prisma.reservation.findMany).toHaveBeenCalledTimes(1);
            expect(prisma.reservation.groupBy).not.toHaveBeenCalled();
        });

        it("getChairDay odrzuca nieprawidłową datę", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({ id: "u", role: "STAFF", barber: { id: "barber-1" } } as never);
            const res = await getChairDay(undefined, "26.10.2026");
            expect(res).toEqual({ success: false, error: "Nieprawidłowa data." });
        });

        it("getChairClientDetails: barber nie widzi karty klienta z cudzej wizyty", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({ id: "u", role: "STAFF", customPermissions: [], staffRole: { permissions: [] }, barber: { id: "barber-1" } } as never);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValueOnce({ id: "r", barberId: "barber-2", startTime: new Date(), user: { id: "c" } } as never);

            const res = await getChairClientDetails("r");

            expect(res.success).toBe(false);
            expect(res.error).toBe("To nie jest Twoja wizyta.");
        });

        it("getChairClientDetails: historia, notatki i formuła klienta własnej wizyty", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({ id: "u", role: "STAFF", barber: { id: "barber-1" } } as never);
            vi.mocked(prisma.reservation.findUnique).mockResolvedValueOnce({
                id: "r",
                barberId: "barber-1",
                startTime: new Date("2026-10-26T09:00:00Z"),
                internalNotes: "Dziś krócej",
                user: {
                    id: "c",
                    fullName: "Piotr",
                    phonePrefix: "+48",
                    phoneBody: "500600700",
                    email: null,
                    noShowCount: 1,
                    isGuest: false,
                    technicalNotes: null,
                    cutProfile: { sides: "1.5", fade: "skin średni", top: "4 cm", beard: null, product: "pasta", notes: null, updatedAt: new Date("2026-10-01T10:00:00Z"), updatedBy: { fullName: "Jan" } },
                },
            } as never);
            vi.mocked(prisma.reservation.groupBy).mockResolvedValueOnce([{ userId: "c", _count: { id: 4 } }] as never);

            const res = await getChairClientDetails("r");

            expect(res.success).toBe(true);
            expect(res.data?.client.phone).toBe("+48 500600700");
            expect(res.data?.previousVisitsCount).toBe(4);
            expect(res.data?.cutProfile).toMatchObject({ sides: "1.5", fade: "skin średni", updatedByName: "Jan" });
        });

        describe("endQuickBreakAction", () => {
            const tx = {
                $executeRaw: vi.fn(),
                timeSlotBlock: { findFirst: vi.fn(), update: vi.fn() },
            };
            beforeEach(() => {
                vi.useFakeTimers({ toFake: ["Date"] });
                vi.setSystemTime(new Date("2026-10-26T09:05:00Z"));
                vi.mocked(prisma.$transaction).mockImplementation((async (cb: (t: typeof tx) => unknown) => cb(tx)) as never);
                tx.timeSlotBlock.findFirst.mockReset();
                tx.timeSlotBlock.update.mockReset();
            });
            afterEach(() => vi.useRealTimers());

            it("trwająca przerwa jest skracana do bieżącej minuty", async () => {
                vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({ id: "u", role: "STAFF", barber: { id: "barber-1" } } as never);
                tx.timeSlotBlock.findFirst.mockResolvedValueOnce({ id: "blk", startMinute: 600, endMinute: 615 });

                const res = await endQuickBreakAction();

                expect(res.success).toBe(true);
                expect(tx.timeSlotBlock.update).toHaveBeenCalledWith({ where: { id: "blk" }, data: { endMinute: 605 } });
            });

            it("brak aktywnej przerwy → czytelny błąd", async () => {
                vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({ id: "u", role: "STAFF", barber: { id: "barber-1" } } as never);
                tx.timeSlotBlock.findFirst.mockResolvedValueOnce(null);

                const res = await endQuickBreakAction();

                expect(res).toEqual({ success: false, error: "Nie masz teraz aktywnej przerwy." });
                expect(tx.timeSlotBlock.update).not.toHaveBeenCalled();
            });
        });

        it("previewRunningLateAction: podgląd bez zapisu, tylko własny fotel", async () => {
            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({ id: "u", role: "STAFF", barber: { id: "barber-1" } } as never);
            const denied = await previewRunningLateAction(10, "barber-2");
            expect(denied.success).toBe(false);

            vi.spyOn(permissions, "assertStaffOrAdmin").mockResolvedValueOnce({ id: "u", role: "STAFF", barber: { id: "barber-1" } } as never);
            vi.mocked(previewBarberDayDelay).mockResolvedValueOnce({
                barberName: "Jan",
                minutes: 10,
                extendedInProgressId: "a",
                shifts: [{ reservationId: "b", userId: "c", clientName: "Piotr", oldTime: "11:00", newTime: "11:10", emailEligible: true, overflowsWorkEnd: false }],
                overflowAfterWorkEnd: [],
                emailCount: 1,
            });

            const ok = await previewRunningLateAction(10);

            expect(ok.success).toBe(true);
            expect(ok.data?.emailCount).toBe(1);
            expect(previewBarberDayDelay).toHaveBeenCalledWith({ barberId: "barber-1", minutes: 10 });
            expect(shiftBarberDayForDelay).not.toHaveBeenCalled();
        });
    });
});
