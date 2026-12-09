import { prisma } from "./prisma";
import { entryMatchesSlot, offerBookingPath, offerOverlaps } from "./waitlist-rules";
import { toWarsawDayKey } from "./db/locks";
import { getMinutesFromDate, minutesToTimeString } from "./time-utils";
import { getBarberDayAvailability, getClientBookingLeadMinutes } from "./booking/availability";
import { blockMinutesFor } from "./booking/service-durations";
import { sendEmail } from "./notifications/email-dispatcher";
import { transactionalEmailHtml } from "./notifications/email-layout";
import { getPublicSalonProfile } from "./settings/public-settings";

export type WaitlistStatus = "WAITING" | "OFFERED" | "ACCEPTED" | "DECLINED" | "EXPIRED";
export type WaitlistTimeRange = "ALL_DAY" | "MORNING" | "AFTERNOON";

export interface WaitlistOfferedSlot {
    date: string;
    time: string;
    startTimeIso: string;
    endTimeIso: string;
    offeredAt: string;
    expiresAt?: string;
    barberId?: string;
    barberName?: string;
    bookingPath?: string;
}

export interface WaitlistEntry {
    id: string;
    userId: string;
    userEmail: string;
    userName: string;
    userPhone?: string;
    barberId: string;
    barberName: string;
    targetDate: string;
    preferredTimeRange: WaitlistTimeRange;
    serviceIds: string[];
    serviceNames: string[];
    currentReservationId?: string;
    status: WaitlistStatus;
    offeredSlot?: WaitlistOfferedSlot;
    createdAt: string;
    updatedAt: string;
}

const STATUSES: WaitlistStatus[] = ["WAITING", "OFFERED", "ACCEPTED", "DECLINED", "EXPIRED"];
const RANGES: WaitlistTimeRange[] = ["ALL_DAY", "MORNING", "AFTERNOON"];

type Row = NonNullable<Awaited<ReturnType<typeof prisma.waitlistEntry.findFirst>>>;

function isOfferedSlot(v: unknown): v is WaitlistOfferedSlot {
    return Boolean(v && typeof v === "object" && "startTimeIso" in v);
}

function toEntry(row: Row): WaitlistEntry {
    const status = (STATUSES.includes(row.status as WaitlistStatus) ? row.status : "WAITING") as WaitlistStatus;
    const offeredSlot = isOfferedSlot(row.offeredSlot) ? row.offeredSlot : undefined;
    const lapsed = status === "OFFERED" && offeredSlot && new Date(offeredSlot.startTimeIso).getTime() < Date.now();
    return {
        id: row.id,
        userId: row.userId,
        userEmail: row.userEmail ?? "",
        userName: row.userName ?? "Klient",
        userPhone: row.userPhone ?? undefined,
        barberId: row.barberId,
        barberName: row.barberName ?? "",
        targetDate: row.targetDate ?? "",
        preferredTimeRange: (RANGES.includes(row.timeRange as WaitlistTimeRange) ? row.timeRange : "ALL_DAY") as WaitlistTimeRange,
        serviceIds: row.serviceIds,
        serviceNames: row.serviceNames,
        currentReservationId: row.currentReservationId ?? undefined,
        status: lapsed ? "WAITING" : status,
        offeredSlot: lapsed ? undefined : offeredSlot,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
    };
}

/** Wpisy kolejki (opcjonalnie filtrowane). */
export async function getWaitlistEntries(filter: { targetDate?: string; userId?: string; statuses?: WaitlistStatus[] } = {}): Promise<WaitlistEntry[]> {
    const rows = await prisma.waitlistEntry.findMany({
        where: {
            ...(filter.targetDate ? { targetDate: filter.targetDate } : {}),
            ...(filter.userId ? { userId: filter.userId } : {}),
            ...(filter.statuses ? { status: { in: filter.statuses } } : {}),
        },
        orderBy: { createdAt: "asc" },
    });
    return rows.map(toEntry).filter((e) => !filter.statuses || filter.statuses.includes(e.status));
}

/** Dodaje klienta do kolejki rezerwowej na zwolniony termin. */
export async function addToWaitlist(data: {
    userId: string;
    userEmail: string;
    userName: string;
    userPhone?: string;
    barberId: string;
    barberName: string;
    targetDate: string;
    preferredTimeRange?: WaitlistTimeRange;
    serviceIds: string[];
    serviceNames: string[];
    currentReservationId?: string;
}): Promise<WaitlistEntry> {
    const row = await prisma.waitlistEntry.create({
        data: {
            userId: data.userId,
            userEmail: data.userEmail,
            userName: data.userName,
            userPhone: data.userPhone ?? null,
            barberId: data.barberId,
            barberName: data.barberName,
            targetDate: data.targetDate,
            timeRange: data.preferredTimeRange ?? "ALL_DAY",
            serviceIds: data.serviceIds,
            serviceNames: data.serviceNames,
            currentReservationId: data.currentReservationId ?? null,
            status: "WAITING",
        },
    });
    return toEntry(row);
}

/** Aktywne zgłoszenia użytkownika. */
export async function getUserWaitlistEntries(userId: string): Promise<WaitlistEntry[]> {
    await expireStaleWaitlist().catch(() => undefined);
    return getWaitlistEntries({ userId, statuses: ["WAITING", "OFFERED"] });
}

/** Rezygnacja klienta z kolejki. */
export async function cancelWaitlistEntry(id: string, userId: string): Promise<boolean> {
    const res = await prisma.waitlistEntry.updateMany({
        where: { id, userId, status: { in: ["WAITING", "OFFERED"] } },
        data: { status: "DECLINED" },
    });
    return res.count > 0;
}

/** Wpisy na miniony dzień wygasają; oferty terminów, które już minęły, wracają do oczekiwania. */
export async function expireStaleWaitlist(now = new Date()): Promise<void> {
    const today = toWarsawDayKey(now);
    const stale = await prisma.waitlistEntry.findMany({
        where: { status: { in: ["WAITING", "OFFERED"] }, targetDate: { lt: today } },
        select: { id: true, userId: true, targetDate: true },
    });
    if (stale.length) {
        await prisma.waitlistEntry.updateMany({ where: { id: { in: stale.map((s) => s.id) } }, data: { status: "EXPIRED", offeredSlot: undefined } });
        await prisma.notification.createMany({
            data: stale.map((s) => ({
                userId: s.userId,
                title: "Wpis w kolejce wygasł",
                message: `Na ${s.targetDate ? dayLabel(s.targetDate) : "wybrany dzień"} nie zwolnił się pasujący termin. Możesz zapisać się na inny dzień.`,
                type: "WAITLIST" as const,
                linkUrl: "/reservations",
            })),
        });
    }
    const offered = await prisma.waitlistEntry.findMany({ where: { status: "OFFERED", targetDate: today }, select: { id: true, offeredSlot: true } });
    const lapsed = offered.filter((o) => isOfferedSlot(o.offeredSlot) && new Date(o.offeredSlot.startTimeIso) <= now).map((o) => o.id);
    if (lapsed.length) await prisma.waitlistEntry.updateMany({ where: { id: { in: lapsed }, status: "OFFERED" }, data: { status: "WAITING" } });
}

const origin = () => process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const dayLabel = (date: string) =>
    new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${date}T12:00:00Z`));

/**
 * Zwolniony termin → oferta dla WSZYSTKICH pasujących osób naraz („kto pierwszy, ten lepszy”):
 * ten dzień, ten barber albo „dowolny”, pora dnia, a usługi klienta mieszczą się w wolnym oknie u tego barbera.
 * Termin nie jest blokowany – rezerwuje ten, kto pierwszy potwierdzi (zwykła ścieżka rezerwacji z pełną walidacją).
 * Powiadomienie w aplikacji + e-mail z linkiem do gotowej rezerwacji. Zwraca liczbę wysłanych ofert.
 */
export async function notifyWaitlistOnSlotFreed({
    barberId,
    date,
    time,
    startTimeIso,
}: {
    barberId: string;
    date: string;
    time: string;
    startTimeIso: string;
    endTimeIso?: string;
}): Promise<number> {
    const start = new Date(startTimeIso);
    if (start.getTime() <= Date.now()) return 0;
    await expireStaleWaitlist();
    const startMinute = getMinutesFromDate(start);
    const rows = await prisma.waitlistEntry.findMany({
        where: { status: "WAITING", targetDate: date, barberId: { in: [barberId, "any"] } },
        orderBy: { createdAt: "asc" },
    });
    const matching = rows.filter((r) => entryMatchesSlot(r, { date, barberId, startMinute }));
    if (matching.length === 0) return 0;

    const barber = await prisma.barber.findUnique({ where: { id: barberId }, select: { name: true, isActive: true } });
    if (!barber?.isActive) return 0;

    const serviceIds = [...new Set(matching.flatMap((r) => r.serviceIds))];
    const services = await prisma.service.findMany({
        where: { id: { in: serviceIds }, isActive: true },
        select: { id: true, duration: true, bufferTime: true, barbers: { select: { id: true } }, barberOverrides: { where: { barberId }, select: { barberId: true, customDuration: true, customBuffer: true } } },
    });
    const byId = new Map(services.map((s) => [s.id, s]));
    const lead = await getClientBookingLeadMinutes();
    const dayCache = new Map<number, Awaited<ReturnType<typeof getBarberDayAvailability>>>();
    /** Długość bloku (min), gdy usługi wpisu mieszczą się od zwolnionej godziny; inaczej null. */
    const fits = async (entryServiceIds: string[]): Promise<number | null> => {
        const list = entryServiceIds.map((id) => byId.get(id)).filter((s): s is NonNullable<typeof s> => Boolean(s));
        if (list.length !== entryServiceIds.length || list.length === 0) return null;
        if (!list.every((s) => s.barbers.length === 0 || s.barbers.some((b) => b.id === barberId))) return null;
        const block = blockMinutesFor(list, barberId);
        if (!dayCache.has(block)) dayCache.set(block, await getBarberDayAvailability(barberId, date, block, new Date(), lead));
        const day = dayCache.get(block)!;
        return day.isWorking && day.slots.includes(time) && !day.unavailableSlots.includes(time) && !day.pastSlots.includes(time) ? block : null;
    };

    const salon = await getPublicSalonProfile().catch(() => null);
    let sent = 0;
    for (const entry of matching) {
        const block = await fits(entry.serviceIds);
        if (block === null) continue;
        const offerEndIso = new Date(new Date(startTimeIso).getTime() + block * 60_000).toISOString();
        const bookingPath = offerBookingPath(entry.id, { barberId, date, time }, entry.serviceIds);
        const offeredSlot: WaitlistOfferedSlot = { date, time, startTimeIso, endTimeIso: offerEndIso, offeredAt: new Date().toISOString(), barberId, barberName: barber.name, bookingPath };
        const claimed = await prisma.waitlistEntry.updateMany({
            where: { id: entry.id, status: "WAITING" },
            data: { status: "OFFERED", offeredSlot: offeredSlot as unknown as object },
        });
        if (claimed.count === 0) continue;
        sent++;
        const when = `${dayLabel(date)}, ${time}`;
        await prisma.notification
            .create({
                data: {
                    userId: entry.userId,
                    title: "Zwolnił się termin z Twojej kolejki",
                    message: `${when} u ${barber.name}. Kto pierwszy potwierdzi, ten rezerwuje – kliknij, aby zarezerwować.`,
                    type: "WAITLIST",
                    linkUrl: bookingPath,
                },
            })
            .catch((err: unknown) => console.error("[waitlist] Powiadomienie w aplikacji:", err));
        if (entry.userEmail) {
            await sendEmail({
                to: entry.userEmail,
                subject: `Zwolnił się termin: ${when}`,
                replyTo: salon?.email || undefined,
                text: `Zwolnił się termin ${when} u ${barber.name}. Kto pierwszy potwierdzi, ten rezerwuje: ${origin()}${bookingPath}`,
                html: transactionalEmailHtml({
                    heading: "Zwolnił się termin z Twojej kolejki",
                    intro: `Dobra wiadomość – zwolnił się termin, na który czekasz. Termin dostają naraz wszystkie osoby z kolejki: rezerwuje ten, kto pierwszy potwierdzi.`,
                    rows: [
                        ["Termin", when],
                        ["Barber", barber.name],
                        ["Usługi", entry.serviceNames.join(", ") || "–"],
                    ],
                    cta: { label: "Zarezerwuj ten termin", url: `${origin()}${bookingPath}` },
                    salon,
                }),
            }).catch((err: unknown) => console.error("[waitlist] E-mail z ofertą:", err));
        }
    }
    return sent;
}

/**
 * Po zapisaniu wizyty: wpis, z którego klient zarezerwował, jest zamknięty (ACCEPTED);
 * pozostałe oferty tego terminu wracają do oczekiwania z informacją „termin zajęty – zostajesz w kolejce”.
 */
export async function settleWaitlistAfterBooking(input: { barberId: string; start: Date; end: Date; userId: string; waitlistEntryId?: string | null }): Promise<void> {
    if (input.waitlistEntryId) {
        await prisma.waitlistEntry.updateMany({ where: { id: input.waitlistEntryId, userId: input.userId, status: { in: ["WAITING", "OFFERED"] } }, data: { status: "ACCEPTED" } });
    }
    const date = toWarsawDayKey(input.start);
    const offered = await prisma.waitlistEntry.findMany({ where: { status: "OFFERED", targetDate: date }, select: { id: true, userId: true, offeredSlot: true } });
    const taken = offered.filter((o) => o.userId !== input.userId && isOfferedSlot(o.offeredSlot) && offerOverlaps(o.offeredSlot, { barberId: input.barberId, start: input.start, end: input.end }));
    for (const o of taken) {
        const res = await prisma.waitlistEntry.updateMany({ where: { id: o.id, status: "OFFERED" }, data: { status: "WAITING" } });
        if (res.count === 0) continue;
        const slot = o.offeredSlot as unknown as WaitlistOfferedSlot;
        await prisma.notification
            .create({
                data: {
                    userId: o.userId,
                    title: "Termin z kolejki jest już zajęty",
                    message: `Ktoś był szybszy – termin ${slot.time} (${dayLabel(slot.date)}) jest zarezerwowany. Zostajesz w kolejce na ten dzień.`,
                    type: "WAITLIST",
                    linkUrl: "/profile",
                },
            })
            .catch(() => undefined);
    }
}

/** „Nie pasuje mi” – oferta tego terminu znika, klient zostaje w kolejce na inne terminy tego dnia. */
export async function skipWaitlistOffer(id: string, userId: string): Promise<boolean> {
    const res = await prisma.waitlistEntry.updateMany({ where: { id, userId, status: "OFFERED" }, data: { status: "WAITING" } });
    return res.count > 0;
}

/** Czy klient już czeka na ten dzień u tego barbera (bez duplikatów w kolejce). */
export async function findActiveWaitlistEntry(userId: string, barberId: string, targetDate: string) {
    return prisma.waitlistEntry.findFirst({ where: { userId, barberId, targetDate, status: { in: ["WAITING", "OFFERED"] } }, select: { id: true } });
}

/** Zwolniony termin wizyty (odwołanie, przełożenie) → oferty dla kolejki. Błędy tylko logowane – nie psują akcji. */
export async function offerFreedReservationSlot(r: { barberId: string; startTime: Date; endTime?: Date }): Promise<void> {
    try {
        if (!r?.startTime) return;
        const endTime = r.endTime ?? new Date(r.startTime.getTime() + 60 * 60 * 1000);
        await notifyWaitlistOnSlotFreed({
            barberId: r.barberId,
            date: toWarsawDayKey(r.startTime),
            time: slotTime(r.startTime),
            startTimeIso: r.startTime.toISOString(),
            endTimeIso: endTime.toISOString(),
        });
    } catch (err) {
        console.error("[waitlist] Oferta po zwolnieniu terminu:", err);
    }
}

/** Godzina HH:mm wizyty w strefie salonu (pomocnicze dla wywołań). */
export function slotTime(d: Date): string {
    return minutesToTimeString(getMinutesFromDate(d));
}
