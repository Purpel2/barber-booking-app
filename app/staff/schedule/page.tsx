import Link from "next/link";
import { ChevronLeft, ChevronRight, Coffee, Repeat } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { assertStaffOrAdmin } from "@/lib/auth/permissions";
import { getBarberDailySchedule, type BarberDailyScheduleResult } from "@/lib/staff/schedules";
import { toWarsawDayKey } from "@/lib/db/locks";
import { warsawDayBounds } from "@/lib/admin/warsaw-range";
import { getMinutesFromDate } from "@/lib/time-utils";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { RESERVATION_STATUS_BADGE } from "@/lib/ui/status-tones";
import { SCHEDULE_VIEWS, addMonthsKey, buildMonthGrid, chunk, daysInMonth, monthStart, parseDayKey, parseScheduleView, type ScheduleView } from "@/lib/staff/schedule-views";
import { addDaysKey, dayLabel, minuteToHHMM, mondayOf } from "../_lib/day-key";
import { BTN_SECONDARY, CARD, FOCUS_RING, ICON_BTN, SECTION_LABEL } from "../_lib/ui";
import { loadTimeOffRequests } from "@/lib/staff/time-off-data";
import { TimeOffPanel } from "./_components/TimeOffPanel";
import { resolvePreviewBarber } from "@/lib/staff/preview-barber-server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Grafik" };

const monthFormatter = new Intl.DateTimeFormat("pl-PL", { month: "long", year: "numeric", timeZone: "UTC" });
const monthLabel = (k: string) => {
    const [y, m] = k.split("-").map(Number);
    return monthFormatter.format(new Date(Date.UTC(y, m - 1, 15)));
};
const visitsWord = (n: number) => (n === 1 ? "wizyta" : n > 1 && n < 5 ? "wizyty" : "wizyt");
const WEEKDAYS = ["Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Nd"];

/** Grafik wielu dni – porcjami po tygodniu (3 zapytania na dzień), żeby nie wyczerpać puli połączeń. */
async function loadSchedules(barberId: string, days: string[]): Promise<BarberDailyScheduleResult[]> {
    const out: BarberDailyScheduleResult[] = [];
    for (const part of chunk(days, 7)) out.push(...(await Promise.all(part.map((d) => getBarberDailySchedule(barberId, d)))));
    return out;
}

/**
 * Grafik barbera: Dzień / Tydzień (domyślnie) / Miesiąc. Godziny pracy, przerwy, wolne, zastępstwa i liczba wizyt.
 * Administrator może podejrzeć grafik wybranego barbera (?barberId=).
 */
export default async function StaffSchedulePage(props: { searchParams: Promise<{ view?: string; week?: string; date?: string; barberId?: string }> }) {
    const user = await assertStaffOrAdmin();
    const sp = await props.searchParams;

    const barberId =
        user.role === "ADMIN" && sp.barberId
            ? sp.barberId
            : user.barber?.id ?? (user.role === "ADMIN" ? (await resolvePreviewBarber())?.id : undefined);

    if (!barberId) {
        return (
            <main className="max-w-xl mx-auto px-4 py-10">
                <div className={`${CARD} p-6 text-center space-y-2`}>
                    <h1 className="font-headline text-lg font-bold">Brak grafiku</h1>
                    <p className="text-sm text-on-surface-variant">Twoje konto nie jest połączone z profilem barbera.</p>
                </div>
            </main>
        );
    }

    const today = toWarsawDayKey(new Date());
    const view = parseScheduleView(sp.view);
    const anchor = parseDayKey(sp.date ?? sp.week, today);
    const barberQuery = user.role === "ADMIN" && sp.barberId ? `&barberId=${encodeURIComponent(sp.barberId)}` : "";
    const href = (v: ScheduleView, date: string) => `/staff/schedule?view=${v}&date=${date}${barberQuery}`;

    const days = view === "day" ? [anchor] : view === "week" ? Array.from({ length: 7 }, (_, i) => addDaysKey(mondayOf(anchor), i)) : daysInMonth(anchor);
    const start = warsawDayBounds(days[0]).start;
    const end = warsawDayBounds(days[days.length - 1]).end;

    const [barber, schedules, reservations, timeOff] = await Promise.all([
        prisma.barber.findUnique({ where: { id: barberId }, select: { name: true } }),
        loadSchedules(barberId, days),
        prisma.reservation.findMany({
            where: { barberId, startTime: { gte: start, lt: end }, status: { notIn: ["CANCELLED", "NO_SHOW"] } },
            select: {
                id: true,
                startTime: true,
                endTime: true,
                status: true,
                user: { select: { fullName: true } },
                services: { select: { service: { select: { name: true } } } },
            },
            orderBy: { startTime: "asc" },
        }),
        view === "week" ? loadTimeOffRequests({ barberId }, 20) : Promise.resolve(null),
    ]);

    const scheduleByDay = new Map(days.map((d, i) => [d, schedules[i]]));
    const visitsByDay = new Map<string, number>();
    for (const r of reservations) {
        const k = toWarsawDayKey(r.startTime);
        visitsByDay.set(k, (visitsByDay.get(k) ?? 0) + 1);
    }

    const step = (dir: -1 | 1) => (view === "day" ? addDaysKey(anchor, dir) : view === "week" ? addDaysKey(mondayOf(anchor), 7 * dir) : addMonthsKey(monthStart(anchor), dir));
    const rangeLabel = view === "day" ? dayLabel(anchor, true) : view === "week" ? `${dayLabel(days[0])} – ${dayLabel(days[6])}` : monthLabel(anchor);
    const prevLabel = view === "day" ? "Poprzedni dzień" : view === "week" ? "Poprzedni tydzień" : "Poprzedni miesiąc";
    const nextLabel = view === "day" ? "Następny dzień" : view === "week" ? "Następny tydzień" : "Następny miesiąc";
    const todayLabel = view === "day" ? "Dziś" : view === "week" ? "Ten tydzień" : "Ten miesiąc";

    return (
        <main className="max-w-400 mx-auto px-4 md:px-6 py-6 space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0">
                    <p className={SECTION_LABEL}>Grafik</p>
                    <h1 className="font-headline text-2xl font-black">{barber?.name ?? "Barber"}</h1>
                    <p className="text-sm text-on-surface-variant tabular-nums first-letter:uppercase">{rangeLabel}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <nav aria-label="Widok grafiku" className="inline-flex p-1 rounded-xl bg-surface-container-low border border-outline-variant/30">
                        {SCHEDULE_VIEWS.map((v) => (
                            <Link
                                key={v.id}
                                href={href(v.id, anchor)}
                                aria-current={view === v.id ? "page" : undefined}
                                className={`min-h-11 pointer-coarse:min-h-14 px-4 inline-flex items-center rounded-lg text-sm font-semibold ${FOCUS_RING} ${view === v.id ? "bg-primary text-on-primary" : "text-on-surface-variant hover:text-on-surface"
                                    }`}
                            >
                                {v.label}
                            </Link>
                        ))}
                    </nav>
                    <Link href={href(view, step(-1))} className={ICON_BTN} aria-label={prevLabel}>
                        <ChevronLeft className="w-5 h-5" aria-hidden />
                    </Link>
                    <Link href={href(view, today)} className={BTN_SECONDARY}>
                        {todayLabel}
                    </Link>
                    <Link href={href(view, step(1))} className={ICON_BTN} aria-label={nextLabel}>
                        <ChevronRight className="w-5 h-5" aria-hidden />
                    </Link>
                </div>
            </div>

            {view === "week" && (
                <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-7">
                    {days.map((d) => (
                        <DayCard key={d} dayKey={d} s={scheduleByDay.get(d)!} today={today} visits={visitsByDay.get(d) ?? 0} chairHref={`/staff/my-chair?date=${d}${barberQuery}`} dayHref={href("day", d)} />
                    ))}
                </ol>
            )}

            {view === "day" && (
                <div className="grid gap-4 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] items-start">
                    <ol>
                        <DayCard dayKey={anchor} s={scheduleByDay.get(anchor)!} today={today} visits={visitsByDay.get(anchor) ?? 0} chairHref={`/staff/my-chair?date=${anchor}${barberQuery}`} />
                    </ol>
                    <section aria-label="Wizyty dnia" className={`${CARD} p-4 space-y-3 min-w-0`}>
                        <h2 className={SECTION_LABEL}>Wizyty</h2>
                        {reservations.length === 0 ? (
                            <p className="text-sm text-on-surface-variant">Brak wizyt.</p>
                        ) : (
                            <ul className="divide-y divide-outline-variant/30">
                                {reservations.map((r) => {
                                    const st = RESERVATION_STATUS_BADGE[r.status] ?? { tone: "neutral" as const, label: r.status };
                                    return (
                                        <li key={r.id} className="py-3 grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3">
                                            <span className="font-semibold tabular-nums">
                                                {minuteToHHMM(getMinutesFromDate(r.startTime))}
                                                <span className="block text-xs text-on-surface-variant">{minuteToHHMM(getMinutesFromDate(r.endTime))}</span>
                                            </span>
                                            <span className="min-w-0">
                                                <span className="block font-semibold truncate">{r.user.fullName}</span>
                                                <span className="block text-sm text-on-surface-variant truncate">{r.services.map((x) => x.service.name).join(", ")}</span>
                                            </span>
                                            <StatusBadge tone={st.tone} hideDot>
                                                {st.label}
                                            </StatusBadge>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </section>
                </div>
            )}

            {view === "month" && (
                <section aria-label={`Grafik: ${monthLabel(anchor)}`} className={`${CARD} p-2 sm:p-4`}>
                    <div className="grid grid-cols-7 gap-1 sm:gap-2" role="row">
                        {WEEKDAYS.map((w) => (
                            <span key={w} role="columnheader" className="text-center text-xs font-bold text-on-surface-variant py-1">
                                {w}
                            </span>
                        ))}
                    </div>
                    <div className="mt-1 space-y-1 sm:space-y-2">
                        {buildMonthGrid(anchor).map((week, wi) => (
                            <div key={wi} className="grid grid-cols-7 gap-1 sm:gap-2">
                                {week.map((d, di) => {
                                    if (!d) return <span key={di} aria-hidden />;
                                    const s = scheduleByDay.get(d)!;
                                    const working = !s.isDayOff && s.workHours;
                                    const visits = visitsByDay.get(d) ?? 0;
                                    const isToday = d === today;
                                    const label = `${dayLabel(d, true)}: ${working && s.workHours ? `${minuteToHHMM(s.workHours.startMinute)}–${minuteToHHMM(s.workHours.endMinute)}, ${visits} ${visitsWord(visits)}` : "wolne"}`;
                                    return (
                                        <Link
                                            key={d}
                                            href={href("day", d)}
                                            aria-label={label}
                                            data-testid="month-day"
                                            className={`min-h-16 sm:min-h-24 min-w-0 rounded-xl border p-1.5 sm:p-2 flex flex-col gap-0.5 sm:gap-1 ${FOCUS_RING} ${isToday ? "border-primary" : "border-outline-variant/30"
                                                } ${working ? "bg-surface-container-low hover:border-primary/50" : "bg-surface-container-lowest text-on-surface-variant"}`}
                                        >
                                            <span className={`text-sm font-bold tabular-nums ${isToday ? "text-primary" : ""}`}>{Number(d.slice(8))}</span>
                                            {working && s.workHours ? (
                                                <>
                                                    <span className="hidden sm:block text-xs tabular-nums truncate">
                                                        {minuteToHHMM(s.workHours.startMinute)}–{minuteToHHMM(s.workHours.endMinute)}
                                                    </span>
                                                    <span className="text-xs tabular-nums truncate">
                                                        {visits}
                                                        <span className="hidden sm:inline"> {visitsWord(visits)}</span>
                                                    </span>
                                                </>
                                            ) : (
                                                <span className="text-xs truncate">Wolne</span>
                                            )}
                                        </Link>
                                    );
                                })}
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {timeOff && <TimeOffPanel requests={timeOff} today={today} canRequest={user.barber?.id === barberId} />}
        </main>
    );
}

function DayCard({ dayKey: d, s, today, visits, chairHref, dayHref }: { dayKey: string; s: BarberDailyScheduleResult; today: string; visits: number; chairHref: string; dayHref?: string }) {
    const isToday = d === today;
    const working = !s.isDayOff && s.workHours;
    return (
        <li className={`${CARD} p-4 flex flex-col gap-3 ${isToday ? "border-primary/40" : ""}`}>
            <div className="flex items-start justify-between gap-2">
                <div>
                    <p className="font-headline font-bold first-letter:uppercase">{dayLabel(d)}</p>
                    {isToday && (
                        <StatusBadge tone="primary" hideDot>
                            Dziś
                        </StatusBadge>
                    )}
                </div>
                {working ? (
                    <StatusBadge tone={visits > 0 ? "neutral" : "muted"} hideDot className="tabular-nums">
                        {visits} {visitsWord(visits)}
                    </StatusBadge>
                ) : (
                    <StatusBadge tone="muted" hideDot>
                        Wolne
                    </StatusBadge>
                )}
            </div>

            {working && s.workHours ? (
                <p className="text-lg font-semibold tabular-nums">
                    {minuteToHHMM(s.workHours.startMinute)}–{minuteToHHMM(s.workHours.endMinute)}
                </p>
            ) : (
                <p className="text-sm text-on-surface-variant">{s.dayOffReason || "Dzień wolny"}</p>
            )}

            {working && s.breaks.length > 0 && (
                <ul className="space-y-1">
                    {s.breaks.map((b, j) => (
                        <li key={`${b.startMinute}-${j}`} className="flex items-center gap-2 text-sm text-on-surface-variant tabular-nums">
                            <Coffee className="w-4 h-4 text-primary shrink-0" aria-hidden />
                            {minuteToHHMM(b.startMinute)}–{minuteToHHMM(b.endMinute)} · {b.name}
                        </li>
                    ))}
                </ul>
            )}
            {s.partialDayOffRanges.length > 0 && (
                <ul className="space-y-1">
                    {s.partialDayOffRanges.map((r, j) => (
                        <li key={j} className="text-sm text-warning-fg tabular-nums">
                            Nieobecność {minuteToHHMM(r.startMinute)}–{minuteToHHMM(r.endMinute)}
                            {r.reason ? ` · ${r.reason}` : ""}
                        </li>
                    ))}
                </ul>
            )}
            {s.substitution?.isSubstituted && (
                <p className="flex items-center gap-2 text-sm text-on-surface-variant">
                    <Repeat className="w-4 h-4 text-primary shrink-0" aria-hidden /> Zastępstwo: {s.substitution.substituteBarberName}
                </p>
            )}

            {working && (
                <div className="mt-auto grid gap-2">
                    {dayHref && (
                        <Link href={dayHref} className={BTN_SECONDARY}>
                            Szczegóły dnia
                        </Link>
                    )}
                    <Link href={chairHref} className={BTN_SECONDARY}>
                        Otwórz w „Mój fotel”
                    </Link>
                </div>
            )}
        </li>
    );
}
