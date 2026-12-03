"use server";

import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/admin/audit-logger";
import { toWarsawDayKey } from "@/lib/db/locks";
import { reservationsWhere, resolveReservationsFilter, type ReservationsFilter } from "@/lib/admin/reservations-query";
import { RESERVATION_STATUS_BADGE } from "@/lib/ui/status-tones";

const PAYMENT_LABEL: Record<string, string> = { PENDING: "Oczekuje", PAID: "Opłacona", FAILED: "Nieudana", REFUNDED: "Zwrócona" };
const EXPORT_LIMIT = 20000;

/** Eksport CSV całego przefiltrowanego zakresu rezerwacji; każdy eksport trafia do dziennika (DATA_EXPORTED). */
export async function exportReservationsCsvAction(
    input: ReservationsFilter
): Promise<{ error?: string; filename?: string; headers?: string[]; rows?: (string | number)[][]; truncated?: boolean }> {
    const user = await assertPermission("EXPORT_DATA");
    await assertPermission("VIEW_SALON_CALENDAR");
    const filter = resolveReservationsFilter(input, toWarsawDayKey(new Date()));

    const rows = await prisma.reservation.findMany({
        where: reservationsWhere(filter),
        select: {
            id: true,
            startTime: true,
            endTime: true,
            status: true,
            paymentStatus: true,
            paymentMethod: true,
            totalPrice: true,
            createdAt: true,
            cancellationReason: true,
            user: { select: { fullName: true, email: true, phonePrefix: true, phoneBody: true } },
            barber: { select: { name: true } },
            services: { select: { service: { select: { name: true } } } },
        },
        orderBy: { startTime: "asc" },
        take: EXPORT_LIMIT + 1,
    });
    const truncated = rows.length > EXPORT_LIMIT;
    const data = truncated ? rows.slice(0, EXPORT_LIMIT) : rows;

    const filename = `rezerwacje-${filter.from}_${filter.to}`;
    await recordAuditLog({
        userId: user.id,
        action: "DATA_EXPORTED",
        entity: "Reservation",
        entityId: filename,
        newValues: { rowCount: data.length, truncated, scope: "reservations", ...filter },
    });

    const dt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    const hm = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" });
    return {
        filename,
        truncated,
        headers: ["ID", "Termin (Warszawa)", "Koniec", "Status", "Płatność", "Metoda", "Kwota", "Klient", "E-mail", "Telefon", "Barber", "Usługi", "Powód anulowania", "Utworzono"],
        rows: data.map((r) => [
            r.id,
            dt.format(r.startTime),
            hm.format(r.endTime),
            RESERVATION_STATUS_BADGE[r.status]?.label ?? r.status,
            PAYMENT_LABEL[r.paymentStatus] ?? r.paymentStatus,
            r.paymentMethod === "ONLINE" ? "Online" : "W salonie",
            Number(r.totalPrice),
            r.user.fullName ?? "",
            r.user.email ?? "",
            r.user.phoneBody ? `${r.user.phonePrefix || "+48"} ${r.user.phoneBody}` : "",
            r.barber.name,
            r.services.map((s) => s.service.name).join(", "),
            r.cancellationReason ?? "",
            dt.format(r.createdAt),
        ]),
    };
}
