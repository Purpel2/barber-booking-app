import { prisma } from "@/lib/prisma";
import { warsawDayBounds } from "@/lib/admin/warsaw-range";

export interface DayPrintVisit {
    id: string;
    time: string;
    endTime: string;
    clientName: string;
    phone: string | null;
    services: string;
    payment: string;
    status: string | null;
    notes: string | null;
}

export interface DayPrintBarber {
    barberId: string;
    barberName: string;
    visits: DayPrintVisit[];
}

export interface DayPrintRow {
    id: string;
    startTime: Date;
    endTime: Date;
    status: "PENDING_PAYMENT" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
    paymentStatus: "PENDING" | "PAID" | "FAILED" | "REFUNDED";
    totalPrice: number;
    internalNotes: string | null;
    vipCovered: boolean;
    barber: { id: string; name: string };
    client: { fullName: string | null; phonePrefix: string | null; phoneBody: string | null };
    serviceNames: string[];
}

const TIME_FMT = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" });
const PLN = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN", maximumFractionDigits: 2 });

const STATUS_LABEL: Partial<Record<DayPrintRow["status"], string>> = {
    PENDING_PAYMENT: "Czeka na płatność",
    IN_PROGRESS: "W trakcie",
    COMPLETED: "Zakończona",
    NO_SHOW: "Nieobecność",
};

/** Numer telefonu klienta w czytelnej postaci („+48 600 100 200”); null przy braku lub numerze zastępczym. */
export function printablePhone(prefix: string | null, body: string | null): string | null {
    const digits = (body ?? "").replace(/\D/g, "");
    if (digits.length < 6 || /^0+$/.test(digits)) return null;
    return `${prefix?.trim() || "+48"} ${digits.replace(/(\d{3})(?=\d)/g, "$1 ")}`;
}

/** Stan rozliczenia wizyty na wydruku: VIP, opłacona online albo kwota do pobrania na miejscu. */
export function printablePayment(row: Pick<DayPrintRow, "vipCovered" | "paymentStatus" | "totalPrice">): string {
    if (row.vipCovered) return "VIP";
    if (row.paymentStatus === "PAID") return "Opłacona";
    if (row.paymentStatus === "REFUNDED") return "Zwrócona";
    if (row.totalPrice <= 0) return "0 zł";
    return `Do zapłaty ${PLN.format(row.totalPrice)}`;
}

/** Grupuje wizyty dnia po barberach (alfabetycznie), z pominięciem anulowanych; wizyty w kolejności godzin. */
export function buildDayPrint(rows: DayPrintRow[]): DayPrintBarber[] {
    const groups = new Map<string, DayPrintBarber>();
    const sorted = [...rows].filter((r) => r.status !== "CANCELLED").sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
    for (const r of sorted) {
        let group = groups.get(r.barber.id);
        if (!group) {
            group = { barberId: r.barber.id, barberName: r.barber.name, visits: [] };
            groups.set(r.barber.id, group);
        }
        group.visits.push({
            id: r.id,
            time: TIME_FMT.format(r.startTime),
            endTime: TIME_FMT.format(r.endTime),
            clientName: r.client.fullName?.trim() || "Klient",
            phone: printablePhone(r.client.phonePrefix, r.client.phoneBody),
            services: r.serviceNames.join(", ") || "—",
            payment: printablePayment(r),
            status: STATUS_LABEL[r.status] ?? null,
            notes: r.internalNotes?.trim() || null,
        });
    }
    return [...groups.values()].sort((a, b) => a.barberName.localeCompare(b.barberName, "pl"));
}

/** Pobiera wizyty jednego dnia (strefa Europe/Warsaw) i układa je w plan do wydruku. Opcjonalnie tylko dla jednego barbera. */
export async function getDayPrint(dayKey: string, barberId?: string): Promise<DayPrintBarber[]> {
    const { start, end } = warsawDayBounds(dayKey);
    const reservations = await prisma.reservation.findMany({
        where: {
            startTime: { gte: start, lt: end },
            status: { not: "CANCELLED" },
            ...(barberId ? { barberId } : {}),
        },
        select: {
            id: true,
            startTime: true,
            endTime: true,
            status: true,
            paymentStatus: true,
            totalPrice: true,
            internalNotes: true,
            subscriptionUsage: { select: { id: true } },
            barber: { select: { id: true, name: true } },
            user: { select: { fullName: true, phonePrefix: true, phoneBody: true } },
            services: { select: { service: { select: { name: true } } } },
        },
        orderBy: { startTime: "asc" },
    });
    return buildDayPrint(
        reservations.map((r) => ({
            id: r.id,
            startTime: r.startTime,
            endTime: r.endTime,
            status: r.status,
            paymentStatus: r.paymentStatus,
            totalPrice: Number(r.totalPrice),
            internalNotes: r.internalNotes,
            vipCovered: Boolean(r.subscriptionUsage),
            barber: r.barber,
            client: r.user,
            serviceNames: r.services.map((s) => s.service.name),
        })),
    );
}
