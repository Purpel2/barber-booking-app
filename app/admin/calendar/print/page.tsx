import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requirePagePermission } from "@/lib/auth/permissions";
import { toWarsawDayKey } from "@/lib/db/locks";
import { getDayPrint } from "@/lib/admin/day-print";
import { PrintButton } from "./PrintButton";

export const metadata = {
    title: "Plan dnia do druku",
    description: "Lista wizyt dnia z telefonami klientów – kopia na wypadek awarii systemu.",
};

const DAY_FMT = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const STAMP_FMT = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", dateStyle: "short", timeStyle: "short" });

/**
 * Plan dnia do druku (/admin/calendar/print?date=RRRR-MM-DD[&barber=id]): wizyty pogrupowane po barberach
 * z godziną, klientem, telefonem, usługami, stanem płatności i notatką. Papierowa lub PDF-owa kopia
 * pozwala obsłużyć dzień, gdy panel jest niedostępny.
 */
export default async function CalendarPrintPage({ searchParams }: { searchParams: Promise<{ date?: string; barber?: string }> }) {
    await requirePagePermission("VIEW_SALON_CALENDAR", "/admin/calendar");
    const sp = await searchParams;
    const day = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : toWarsawDayKey(new Date());
    const barberId = sp.barber && sp.barber !== "all" ? sp.barber : undefined;
    const groups = await getDayPrint(day, barberId);
    const total = groups.reduce((n, g) => n + g.visits.length, 0);

    return (
        <div className="space-y-6 print:space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
                <Link
                    href={`/admin/calendar?date=${day}`}
                    className="inline-flex items-center gap-2 min-h-11 px-3 rounded-xl text-sm font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    Wróć do kalendarza
                </Link>
                <PrintButton />
            </div>

            <header className="space-y-1">
                <h1 className="text-2xl font-bold text-on-surface first-letter:uppercase">
                    Plan dnia · {DAY_FMT.format(new Date(`${day}T12:00:00Z`))}
                </h1>
                <p className="text-sm text-on-surface-variant">
                    Wizyt: {total} · wygenerowano {STAMP_FMT.format(new Date())}
                </p>
            </header>

            {groups.length === 0 ? (
                <p className="text-on-surface-variant">Brak wizyt tego dnia.</p>
            ) : (
                groups.map((g) => (
                    <section key={g.barberId} className="space-y-2 break-inside-avoid-page">
                        <h2 className="text-lg font-bold text-on-surface">
                            {g.barberName} <span className="text-sm font-medium text-on-surface-variant">· {g.visits.length}</span>
                        </h2>
                        <div className="overflow-x-auto rounded-2xl border border-surface-container-high print:overflow-visible print:rounded-none">
                            <table className="w-full min-w-[40rem] text-sm print:min-w-0 print:text-xs">
                                <thead className="bg-surface-container-low text-left text-on-surface-variant">
                                    <tr>
                                        <th scope="col" className="px-3 py-2 font-semibold w-24">Godzina</th>
                                        <th scope="col" className="px-3 py-2 font-semibold">Klient</th>
                                        <th scope="col" className="px-3 py-2 font-semibold">Telefon</th>
                                        <th scope="col" className="px-3 py-2 font-semibold">Usługi</th>
                                        <th scope="col" className="px-3 py-2 font-semibold">Płatność</th>
                                        <th scope="col" className="px-3 py-2 font-semibold">Uwagi</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-surface-container-high">
                                    {g.visits.map((v) => (
                                        <tr key={v.id} className="align-top break-inside-avoid">
                                            <td className="px-3 py-2 font-semibold tabular-nums whitespace-nowrap">{v.time}–{v.endTime}</td>
                                            <td className="px-3 py-2">{v.clientName}</td>
                                            <td className="px-3 py-2 tabular-nums whitespace-nowrap">{v.phone ?? "—"}</td>
                                            <td className="px-3 py-2">{v.services}</td>
                                            <td className="px-3 py-2 whitespace-nowrap">{v.payment}</td>
                                            <td className="px-3 py-2">{[v.status, v.notes].filter(Boolean).join(" · ") || ""}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                ))
            )}
        </div>
    );
}
