import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth/permissions";
import { listReservationsAction } from "./actions";
import { ReservationsClient } from "./ReservationsClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
    title: "Rezerwacje",
    description: "Rejestr rezerwacji z filtrami statusu, terminu, barbera i płatności.",
};

/** Rejestr rezerwacji: lista z filtrami, szczegóły w AppointmentSheet i eksport CSV zapisywany w dzienniku. */
export default async function AdminReservationsPage() {
    await requirePagePermission("VIEW_SALON_CALENDAR", "/admin/reservations");
    const [initial, barbers] = await Promise.all([
        listReservationsAction({}),
        prisma.barber.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ]);
    return <ReservationsClient initial={initial} barbers={barbers} />;
}
