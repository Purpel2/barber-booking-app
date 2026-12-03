import { prisma } from "@/lib/prisma";
import { countTimeOffDays, type TimeOffRequestView, type TimeOffStatusValue } from "@/lib/staff/time-off";

/** Odczyt wniosków (bez sprawdzania uprawnień — wywołujący odpowiada za autoryzację). */
export async function loadTimeOffRequests(where: { barberId?: string; status?: TimeOffStatusValue[] }, take = 50): Promise<TimeOffRequestView[]> {
    const rows = await prisma.timeOffRequest.findMany({
        where: {
            ...(where.barberId ? { barberId: where.barberId } : {}),
            ...(where.status ? { status: { in: where.status } } : {}),
        },
        include: { barber: { select: { name: true } }, reviewedBy: { select: { fullName: true } } },
        orderBy: [{ status: "asc" }, { startDate: "asc" }],
        take,
    });
    return rows.map((r) => ({
        id: r.id,
        barberId: r.barberId,
        barberName: r.barber.name,
        startDate: r.startDate,
        endDate: r.endDate,
        days: countTimeOffDays(r.startDate, r.endDate),
        reason: r.reason,
        status: r.status,
        reviewNote: r.reviewNote,
        reviewedByName: r.reviewedBy?.fullName ?? null,
        reviewedAt: r.reviewedAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
    }));
}
