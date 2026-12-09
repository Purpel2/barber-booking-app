import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/utils/supabase/server";
import { buildIcs } from "@/lib/calendar/ics";
import { reservationToEvent } from "@/lib/calendar/reservation-event";
import { getPublicSalonProfile } from "@/lib/settings/public-settings";

/** Plik .ics wizyty – tylko dla właściciela rezerwacji (strona potwierdzenia, „Moje wizyty”). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params;
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return new NextResponse("Zaloguj się.", { status: 401 });

    const r = await prisma.reservation.findUnique({
        where: { id },
        select: {
            id: true,
            userId: true,
            startTime: true,
            status: true,
            barber: { select: { name: true } },
            services: { select: { duration: true, service: { select: { name: true } } } },
        },
    });
    if (!r || r.userId !== data.user.id || r.status === "CANCELLED") return new NextResponse("Nie znaleziono wizyty.", { status: 404 });

    const origin = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const salon = await getPublicSalonProfile().catch(() => null);
    const ics = buildIcs(
        reservationToEvent(
            { id: r.id, startTime: r.startTime, durationMinutes: r.services.reduce((a, s) => a + s.duration, 0), barberName: r.barber.name, services: r.services.map((s) => s.service.name) },
            salon,
            origin
        )
    );
    return new NextResponse(ics, {
        headers: {
            "Content-Type": "text/calendar; charset=utf-8",
            "Content-Disposition": `attachment; filename="wizyta-fresh-cut.ics"`,
            "Cache-Control": "private, no-store",
        },
    });
}
