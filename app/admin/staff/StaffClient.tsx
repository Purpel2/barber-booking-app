"use client";

import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { Switch } from "@/app/admin/_kit/ui/Switch";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    CalendarDays,
    CalendarX2,
    CalendarRange,
    Clock,
    Coffee,
    CopyPlus,
    Edit,
    MailPlus,
    Palmtree,
    Plus,
    ShieldCheck,
    Trash2,
} from "lucide-react";
import { PageHeader, Modal } from "@/app/admin/_kit/ui";
import { Avatar } from "@/lib/ui/Avatar";
import { notify } from "@/lib/ui/notify";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive/ConfirmDestructive";
import {
    removeBarberAction,
    toggleBarberActive,
    updateBarberWorkSchedule,
    type StaffMemberDetail,
    type StaffRoleItem,
    type StaffServiceOption,
} from "./actions";
import {
    copyWeekExceptionsAction,
    deleteScheduleExceptionAction,
    type ScheduleExceptionItem,
} from "./exception-actions";
import type { StaffInvitation } from "@/lib/staff-invitations";
import type { ScheduleCollision } from "@/lib/staff/schedule-collisions";
import { ScheduleExceptionModal } from "./_components/ScheduleExceptionModal";
import { MonthPlanner } from "./_components/MonthPlanner";
import { BarberProfileModal } from "./_components/BarberProfileModal";
import { InviteStaffModal } from "./_components/InviteStaffModal";
import { TimeOffQueue } from "./_components/TimeOffQueue";
import type { TimeOffRequestView } from "@/lib/staff/time-off";

interface StaffClientProps {
    initialStaff: StaffMemberDetail[];
    exceptions: ScheduleExceptionItem[];
    services: StaffServiceOption[];
    roles: StaffRoleItem[];
    invitations: StaffInvitation[];
    timeOffRequests: TimeOffRequestView[];
    initialTab?: "team" | "month" | "exceptions" | "timeoff";
    today: string;
}

const DAYS_OF_WEEK = [
    { day: 1, name: "Poniedziałek" },
    { day: 2, name: "Wtorek" },
    { day: 3, name: "Środa" },
    { day: 4, name: "Czwartek" },
    { day: 5, name: "Piątek" },
    { day: 6, name: "Sobota" },
    { day: 7, name: "Niedziela" },
];

const KIND_META: Record<ScheduleExceptionItem["kind"], { label: string; icon: typeof Palmtree; tone: string }> = {
    ABSENCE: { label: "Nieobecność", icon: Palmtree, tone: "text-danger" },
    HOURS: { label: "Inne godziny", icon: Clock, tone: "text-primary" },
    BREAK: { label: "Przerwa", icon: Coffee, tone: "text-warning-fg" },
};

const hhmm = (m?: number | null, fallback = "08:00") =>
    m == null ? fallback : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const toMinute = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
};
const dayLabel = (key: string) => key.split("-").reverse().slice(0, 2).join(".");

function describeException(e: ScheduleExceptionItem): string {
    const dates = e.startDate === e.endDate ? dayLabel(e.startDate) : `${dayLabel(e.startDate)}–${dayLabel(e.endDate)}`;
    const hours = e.startMinute != null && e.endMinute != null ? ` · ${hhmm(e.startMinute)}–${hhmm(e.endMinute)}` : "";
    return `${dates}${hours}`;
}

type ScheduleForm = Record<number, { isWorking: boolean; start: string; end: string }>;

/**
 * Zespół i grafiki: profile (zdjęcie, prowizja, usługi), grafik stały, jeden przepływ wyjątków
 * (nieobecność / inne godziny / przerwa) z obsługą kolizji, kopiowanie tygodnia i zaproszenia.
 */
export default function StaffClient({ initialStaff, exceptions, services, roles, invitations, timeOffRequests, initialTab = "team", today }: StaffClientProps) {
    const router = useRouter();
    const [staffList, setStaffList] = useState(initialStaff);
    const [activeTab, setActiveTab] = useState<"team" | "month" | "exceptions" | "timeoff">(initialTab);
    const [showInactive, setShowInactive] = useState(false);
    const [profileTarget, setProfileTarget] = useState<StaffMemberDetail | "new" | null>(null);
    const [exceptionFor, setExceptionFor] = useState<string | "any" | null>(null);
    const [isInviteOpen, setIsInviteOpen] = useState(false);
    const [scheduleBarber, setScheduleBarber] = useState<StaffMemberDetail | null>(null);
    const [scheduleForm, setScheduleForm] = useState<ScheduleForm>({});
    const [lunchStart, setLunchStart] = useState("12:00");
    const [lunchEnd, setLunchEnd] = useState("12:30");
    const [toDelete, setToDelete] = useState<ScheduleExceptionItem | null>(null);
    const [scheduleCollisions, setScheduleCollisions] = useState<ScheduleCollision[] | null>(null);
    const [isPending, startTransition] = useTransition();

    const [lastInitial, setLastInitial] = useState(initialStaff);
    if (lastInitial !== initialStaff) {
        setLastInitial(initialStaff);
        setStaffList(initialStaff);
    }

    const refresh = () => router.refresh();
    const [toRemove, setToRemove] = useState<StaffMemberDetail | null>(null);

    const confirmRemove = async () => {
        if (!toRemove) return;
        const res = await removeBarberAction(toRemove.barberId);
        if (res.error) return void notify.error(res.error);
        notify.success(res.mode === "ARCHIVED" ? `${toRemove.name}: profil zarchiwizowany, historia zostaje.` : `${toRemove.name}: profil usunięty.`);
        setStaffList((prev) => prev.filter((m) => m.barberId !== toRemove.barberId));
        setToRemove(null);
        refresh();
    };

    const exceptionsByBarber = useMemo(() => {
        const map = new Map<string, ScheduleExceptionItem[]>();
        for (const e of exceptions) map.set(e.barberId, [...(map.get(e.barberId) ?? []), e]);
        return map;
    }, [exceptions]);

    const visibleStaff = staffList.filter((m) => (showInactive ? !m.isActive : m.isActive));
    const inactiveCount = staffList.filter((m) => !m.isActive).length;
    const pendingInvites = invitations.filter((i) => i.status === "PENDING").length;

    const handleToggleActive = (member: StaffMemberDetail) => {
        startTransition(async () => {
            const res = await toggleBarberActive(member.barberId, !member.isActive);
            if (res.error) return void notify.error(res.error);
            notify.success(res.isActive ? "Pracownik aktywny." : "Pracownik wstrzymany.");
            setStaffList((prev) => prev.map((m) => (m.barberId === member.barberId ? { ...m, isActive: Boolean(res.isActive) } : m)));
        });
    };

    const openSchedule = (member: StaffMemberDetail) => {
        setScheduleBarber(member);
        setLunchStart(hhmm(member.breakStartMinute, "12:00"));
        setLunchEnd(hhmm(member.breakEndMinute, "12:30"));
        const form: ScheduleForm = {};
        for (const { day } of DAYS_OF_WEEK) {
            const existing = member.weeklySchedules.find((s) => (s.dayOfWeek === 0 ? 7 : s.dayOfWeek) === day);
            form[day] = existing
                ? { isWorking: existing.isWorking, start: hhmm(existing.startMinute, "09:00"), end: hhmm(existing.endMinute, "17:00") }
                : { isWorking: false, start: "09:00", end: "17:00" };
        }
        setScheduleForm(form);
    };

    const saveSchedule = (confirmCollisions = false) => {
        if (!scheduleBarber) return;
        const payload = DAYS_OF_WEEK.map(({ day }) => {
            const conf = scheduleForm[day];
            return {
                dayOfWeek: day,
                isWorking: conf.isWorking,
                startMinute: conf.isWorking ? toMinute(conf.start) : 0,
                endMinute: conf.isWorking ? toMinute(conf.end) : 0,
            };
        });
        if (payload.some((p) => p.isWorking && p.startMinute >= p.endMinute)) {
            notify.error("Koniec pracy musi być po początku.");
            return;
        }
        startTransition(async () => {
            const res = await updateBarberWorkSchedule(
                scheduleBarber.barberId,
                payload,
                { startMinute: toMinute(lunchStart), endMinute: toMinute(lunchEnd) },
                { confirmCollisions }
            );
            if ("error" in res) return void notify.error(res.error);
            if ("requiresConfirmation" in res) return void setScheduleCollisions(res.collisions);
            setScheduleCollisions(null);
            notify.success(
                res.collisionsAccepted
                    ? `Grafik zapisany. ${res.collisionsAccepted} wizyt poza nowymi godzinami – przenieś je w kalendarzu.`
                    : "Grafik stały zapisany."
            );
            setScheduleBarber(null);
            refresh();
        });
    };

    const copyWeek = (member: StaffMemberDetail) => {
        startTransition(async () => {
            const res = await copyWeekExceptionsAction(member.barberId, today);
            if (res.error) return void notify.error(res.error);
            notify.success(
                res.copied ? `Skopiowano ${res.copied} wyjątk. z tego tygodnia na następny.` : "W tym tygodniu brak wyjątków do skopiowania – grafik stały obowiązuje co tydzień."
            );
            refresh();
        });
    };

    const confirmDelete = async () => {
        if (!toDelete) return;
        const res = await deleteScheduleExceptionAction({ id: toDelete.id, kind: toDelete.kind });
        if (res.error) notify.error(res.error);
        else notify.success("Wyjątek usunięty.");
        setToDelete(null);
        refresh();
    };

    const btnDanger =
        "min-h-11 px-3 rounded-xl bg-surface-input hover:bg-surface-bright border border-surface-container-high text-xs font-semibold text-danger-fg flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
    const btnSecondary =
        "min-h-11 px-3 rounded-xl bg-surface-input hover:bg-surface-bright border border-surface-container-high text-xs font-semibold text-on-surface flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

    const renderException = (e: ScheduleExceptionItem, withBarber: boolean) => {
        const meta = KIND_META[e.kind];
        return (
            <li key={`${e.id}-${e.barberId}`} className="flex items-center justify-between gap-2 rounded-xl border border-surface-container-high bg-surface-input pl-3 min-w-0">
                <span className="min-w-0 text-xs flex items-center gap-2">
                    <meta.icon className={`w-4 h-4 shrink-0 ${meta.tone}`} aria-hidden />
                    <span className="min-w-0">
                        <span className="block font-bold text-on-surface truncate">
                            {withBarber ? `${e.barberName} · ` : ""}
                            {e.isExtraDay ? "Dodatkowy dzień pracy" : meta.label}
                        </span>
                        <span className="block text-on-surface-variant tabular-nums truncate">
                            {describeException(e)}
                            {e.reason && e.kind !== "HOURS" ? ` · ${e.reason}` : ""}
                        </span>
                    </span>
                </span>
                <button
                    type="button"
                    onClick={() => setToDelete(e)}
                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-danger cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    aria-label={`Usuń wyjątek: ${e.isExtraDay ? "Dodatkowy dzień pracy" : meta.label} ${describeException(e)}`}
                >
                    <Trash2 className="w-4 h-4" aria-hidden />
                </button>
            </li>
        );
    };

    return (
        <div className="flex flex-col gap-6 w-full min-w-0">
            <PageHeader
                title="Pracownicy i Grafiki"
                subtitle="Zespół, grafiki i prowizje"
                actions={
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto">
                        <button
                            type="button"
                            onClick={() => setProfileTarget("new")}
                            className="min-h-11 px-4 bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <Plus className="w-4 h-4" aria-hidden />
                            Dodaj pracownika
                        </button>
                        <button type="button" onClick={() => setExceptionFor("any")} className={btnSecondary}>
                            <CalendarX2 className="w-4 h-4 text-primary" aria-hidden />
                            Wyjątek w grafiku
                        </button>
                        <button type="button" onClick={() => setIsInviteOpen(true)} className={btnSecondary}>
                            <MailPlus className="w-4 h-4 text-primary" aria-hidden />
                            Zaproś pracownika{pendingInvites > 0 ? ` (${pendingInvites})` : ""}
                        </button>
                        <Link href="/admin/staff/roles" className={btnSecondary}>
                            <ShieldCheck className="w-4 h-4 text-primary" aria-hidden />
                            Role i uprawnienia
                        </Link>
                    </div>
                }
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
                <div role="tablist" aria-label="Widok" className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto">
                    {([
                        { id: "team", label: `Zespół (${staffList.filter((m) => m.isActive).length})`, short: `Zespół (${staffList.filter((m) => m.isActive).length})`, icon: CalendarDays },
                        { id: "month", label: "Grafik miesiąca", short: "Grafik", icon: CalendarRange },
                        { id: "exceptions", label: `Wyjątki (${exceptions.length})`, short: `Wyjątki (${exceptions.length})`, icon: CalendarX2 },
                        { id: "timeoff", label: `Wnioski urlopowe (${timeOffRequests.filter((r) => r.status === "PENDING").length})`, short: `Urlopy (${timeOffRequests.filter((r) => r.status === "PENDING").length})`, icon: Palmtree },
                    ] as const).map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            role="tab"
                            aria-selected={activeTab === t.id}
                            onClick={() => setActiveTab(t.id)}
                            className={`min-h-11 px-3 sm:px-4 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer flex items-center justify-center sm:justify-start gap-2 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                activeTab === t.id ? "bg-primary text-on-primary" : "text-on-surface-variant hover:text-on-surface bg-surface-input border border-surface-container-high"
                            }`}
                        >
                            <t.icon className="w-4 h-4 shrink-0" aria-hidden />
                            <span className="sm:hidden truncate">{t.short}</span>
                            <span className="hidden sm:inline">{t.label}</span>
                        </button>
                    ))}
                </div>
                {activeTab === "team" && (inactiveCount > 0 || showInactive) && (
                    <div role="group" aria-label="Status pracowników" className="inline-flex rounded-xl border border-surface-container-high bg-surface-input p-1">
                        {[
                            { value: false, label: `Aktywni (${staffList.length - inactiveCount})` },
                            { value: true, label: `Wstrzymani (${inactiveCount})` },
                        ].map((o) => (
                            <button
                                key={String(o.value)}
                                type="button"
                                aria-pressed={showInactive === o.value}
                                onClick={() => setShowInactive(o.value)}
                                className={`min-h-9 px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${showInactive === o.value ? "bg-primary text-on-primary" : "text-on-surface-variant hover:text-on-surface"}`}
                            >
                                {o.label}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {activeTab === "team" && (
                <div className="grid grid-cols-1 gap-4">
                    {visibleStaff.map((member) => {
                        const upcoming = exceptionsByBarber.get(member.barberId) ?? [];
                        return (
                            <article
                                key={member.barberId}
                                className={`border rounded-2xl p-5 flex flex-col xl:flex-row xl:items-start justify-between gap-6 min-w-0 ${
                                    member.isActive ? "bg-surface-container border-surface-container-high" : "bg-surface-container/60 border-surface-container-high/60 opacity-80"
                                }`}
                            >
                                <div className="flex items-start gap-4 min-w-0 xl:w-80 xl:shrink-0">
                                    <Avatar seed={member.barberId} src={member.imageUrl} name={member.name} size="xl" shape="rounded" />
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h2 className="text-base font-bold text-on-surface">{member.name}</h2>
                                            <Switch
                                                checked={member.isActive}
                                                onCheckedChange={() => handleToggleActive(member)}
                                                disabled={isPending}
                                                label={member.isActive ? "Przyjmuje klientów" : "Wstrzymany"}
                                                aria-label={`${member.name}: ${member.isActive ? "przyjmuje klientów" : "wstrzymany"}`}
                                            />
                                        </div>
                                        <p className="text-xs font-medium text-primary mt-0.5 flex flex-wrap items-center gap-x-1.5">
                                            <span>{member.role}</span>
                                            {member.staffRole && (
                                                <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
                                                    <span aria-hidden>·</span>
                                                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: member.staffRole.color }} aria-hidden />
                                                    {member.staffRole.name}
                                                </span>
                                            )}
                                        </p>
                                        <p className="text-xs text-on-surface-variant mt-1">
                                            Prowizja {member.commission.servicePercent}% · usług: {member.serviceIds.length}
                                        </p>
                                        <div className="flex flex-wrap items-center gap-2 mt-3">
                                            <button type="button" onClick={() => setProfileTarget(member)} className={btnSecondary}>
                                                <Edit className="w-4 h-4 text-primary" aria-hidden />
                                                Profil
                                            </button>
                                            <button type="button" onClick={() => openSchedule(member)} className={btnSecondary}>
                                                <CalendarDays className="w-4 h-4 text-primary" aria-hidden />
                                                Grafik stały
                                            </button>
                                            <button type="button" onClick={() => setExceptionFor(member.barberId)} className={btnSecondary} disabled={!member.isActive}>
                                                <CalendarX2 className="w-4 h-4 text-primary" aria-hidden />
                                                Wyjątek
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => copyWeek(member)}
                                                className={btnSecondary}
                                                disabled={isPending || !member.isActive}
                                                title="Powiela jednorazowe zmiany (inne godziny, dodatkowe przerwy) z bieżącego tygodnia na następny. Nie kopiuje urlopów i nie zmienia grafiku stałego."
                                                aria-describedby={`copy-week-help-${member.barberId}`}
                                            >
                                                <CopyPlus className="w-4 h-4 text-primary" aria-hidden />
                                                Powiel zmiany na kolejny tydzień
                                            </button>
                                            {!member.isActive && (
                                                <button type="button" onClick={() => setToRemove(member)} className={btnDanger}>
                                                    <Trash2 className="w-4 h-4" aria-hidden />
                                                    Usuń
                                                </button>
                                            )}
                                            <span id={`copy-week-help-${member.barberId}`} className="sr-only">
                                                Kopiuje tylko wyjątki „Inne godziny” i „Przerwa”. Urlopy i grafik stały pozostają bez zmian.
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex-1 min-w-0 space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Grafik stały</span>
                                        {member.breakStartMinute != null && member.breakEndMinute != null && (
                                            <span className="text-xs text-primary font-medium flex items-center gap-1">
                                                <Coffee className="w-3.5 h-3.5" aria-hidden />
                                                Lunch {hhmm(member.breakStartMinute)}–{hhmm(member.breakEndMinute)}
                                            </span>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                                        {DAYS_OF_WEEK.map(({ day, name }) => {
                                            const sched = member.weeklySchedules.find((s) => (s.dayOfWeek === 0 ? 7 : s.dayOfWeek) === day);
                                            const isWorking = Boolean(sched?.isWorking);
                                            return (
                                                <div
                                                    key={day}
                                                    className={`p-2 rounded-xl border text-center ${
                                                        isWorking ? "bg-surface-input border-surface-container-high" : "bg-surface-container-lowest/40 border-surface-container-high/40 opacity-60"
                                                    }`}
                                                >
                                                    <span className="text-xs font-bold text-on-surface block">{name.slice(0, 3)}</span>
                                                    <span className={`tabular-nums text-xs block ${isWorking ? "text-primary font-semibold" : "text-on-surface-variant"}`}>
                                                        {isWorking && sched ? `${hhmm(sched.startMinute)}–${hhmm(sched.endMinute)}` : "Wolne"}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                    {upcoming.length > 0 && (
                                        <div>
                                            <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant block mb-1.5">
                                                Najbliższe wyjątki
                                            </span>
                                            <ul className="grid grid-cols-1 lg:grid-cols-2 gap-2">{upcoming.slice(0, 6).map((e) => renderException(e, false))}</ul>
                                        </div>
                                    )}
                                </div>
                            </article>
                        );
                    })}
                    {visibleStaff.length === 0 && (
                        <p className="text-xs text-on-surface-variant text-center py-12">Brak pracowników. Dodaj pierwszą osobę albo wyślij zaproszenie.</p>
                    )}
                </div>
            )}

            {activeTab === "month" && <MonthPlanner />}

            {activeTab === "exceptions" && (
                <section className="rounded-2xl border border-surface-container-high bg-surface-container p-4 space-y-3">
                    {exceptions.length === 0 ? (
                        <p className="text-xs text-on-surface-variant text-center py-8">Brak zaplanowanych wyjątków.</p>
                    ) : (
                        <ul className="grid grid-cols-1 lg:grid-cols-2 gap-2">{exceptions.map((e) => renderException(e, true))}</ul>
                    )}
                </section>
            )}

            {activeTab === "timeoff" && <TimeOffQueue requests={timeOffRequests} />}

            {profileTarget && (
                <BarberProfileModal
                    member={profileTarget === "new" ? null : profileTarget}
                    services={services}
                    onClose={() => setProfileTarget(null)}
                    onSaved={refresh}
                />
            )}

            {exceptionFor && (
                <ScheduleExceptionModal
                    barbers={staffList}
                    initialBarberId={exceptionFor === "any" ? undefined : exceptionFor}
                    today={today}
                    onClose={() => setExceptionFor(null)}
                    onSaved={refresh}
                />
            )}

            {isInviteOpen && <InviteStaffModal roles={roles} invitations={invitations} onClose={() => setIsInviteOpen(false)} onChanged={refresh} />}

            <Modal guardUnsavedChanges
                isOpen={Boolean(scheduleBarber)}
                onClose={() => setScheduleBarber(null)}
                title={`Grafik stały: ${scheduleBarber?.name ?? ""}`}
                icon={<CalendarDays className="w-5 h-5 text-primary" />}
                size="lg"
                footer={
                    <div className="flex items-center justify-end gap-2 w-full">
                        <button type="button" onClick={() => setScheduleBarber(null)} className={btnSecondary}>
                            Anuluj
                        </button>
                        <button
                            type="button"
                            onClick={() => saveSchedule()}
                            disabled={isPending}
                            className="inline-flex min-h-11 px-5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors items-center justify-center"
                        >
                            {isPending ? "Zapisywanie…" : "Zapisz grafik"}
                        </button>
                    </div>
                }
            >
                {scheduleBarber && (
                    <div className="space-y-4">
                        <p className="text-xs text-on-surface-variant">
                            Grafik stały powtarza się co tydzień, dopóki go nie zmienisz. Jednorazowe zmiany (urlop, inne godziny, przerwa) dodaj jako „Wyjątek”; „Powiel zmiany na kolejny tydzień” kopiuje tylko takie wyjątki.
                        </p>
                        <fieldset className="grid grid-cols-2 gap-3 rounded-xl border border-surface-container-high p-3">
                            <legend className="px-1 text-xs font-bold text-on-surface flex items-center gap-1.5">
                                <Coffee className="w-3.5 h-3.5 text-primary" aria-hidden />
                                Przerwa obiadowa (codziennie)
                            </legend>
                            <p className="col-span-2 text-xs text-on-surface-variant">Obowiązuje w każdy dzień pracy. Jednorazową przerwę dodaj przyciskiem „Wyjątek”, typ „Przerwa”.</p>
                            <label className="text-xs text-on-surface-variant">
                                Od
                                <input type="time" value={lunchStart} onChange={(e) => setLunchStart(e.target.value)} className="mt-1 w-full min-h-11 bg-surface-container border border-surface-container-high text-on-surface text-xs rounded-xl px-2 tabular-nums" />
                            </label>
                            <label className="text-xs text-on-surface-variant">
                                Do
                                <input type="time" value={lunchEnd} onChange={(e) => setLunchEnd(e.target.value)} className="mt-1 w-full min-h-11 bg-surface-container border border-surface-container-high text-on-surface text-xs rounded-xl px-2 tabular-nums" />
                            </label>
                        </fieldset>
                        <div className="space-y-2">
                            {DAYS_OF_WEEK.map(({ day, name }) => {
                                const conf = scheduleForm[day] ?? { isWorking: false, start: "09:00", end: "17:00" };
                                const set = (patch: Partial<typeof conf>) => setScheduleForm((prev) => ({ ...prev, [day]: { ...conf, ...patch } }));
                                return (
                                    <div key={day} className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl bg-surface-input border border-surface-container-high text-xs">
                                        <label className="min-h-11 flex items-center gap-3 cursor-pointer w-36">
                                            <Checkbox bare checked={conf.isWorking} onChange={(e) => set({ isWorking: e.target.checked })} />
                                            <span className="font-semibold text-on-surface">{name}</span>
                                        </label>
                                        {conf.isWorking ? (
                                            <div className="flex items-center gap-2">
                                                <input type="time" aria-label={`${name} od`} value={conf.start} onChange={(e) => set({ start: e.target.value })} className="min-h-11 bg-surface-container border border-surface-container-high text-on-surface text-xs rounded-xl px-2 tabular-nums" />
                                                <span className="text-on-surface-variant">–</span>
                                                <input type="time" aria-label={`${name} do`} value={conf.end} onChange={(e) => set({ end: e.target.value })} className="min-h-11 bg-surface-container border border-surface-container-high text-on-surface text-xs rounded-xl px-2 tabular-nums" />
                                            </div>
                                        ) : (
                                            <span className="text-on-surface-variant">Nie pracuje</span>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </Modal>

            <ConfirmDestructive
                isOpen={Boolean(scheduleCollisions)}
                onClose={() => setScheduleCollisions(null)}
                onConfirm={() => saveSchedule(true)}
                title={`Nowy grafik koliduje z ${scheduleCollisions?.length ?? 0} wizytami`}
                description={
                    scheduleCollisions
                        ? `${scheduleCollisions
                              .slice(0, 5)
                              .map((c) => `${c.date} ${c.time} – ${c.clientName}: ${c.reason}`)
                              .join("; ")}${scheduleCollisions.length > 5 ? `; i ${scheduleCollisions.length - 5} więcej` : ""}. Wizyty zostaną w kalendarzu – trzeba je przenieść lub odwołać ręcznie.`
                        : ""
                }
                confirmButtonText="Zapisz mimo to"
            />

            <ConfirmDestructive
                isOpen={Boolean(toDelete)}
                onClose={() => setToDelete(null)}
                onConfirm={confirmDelete}
                title="Usuń wyjątek w grafiku"
                description={toDelete ? `${KIND_META[toDelete.kind].label} (${toDelete.barberName}, ${describeException(toDelete)}) zostanie usunięty – terminy wrócą do grafiku stałego.` : ""}
                confirmButtonText="Usuń"
                isDestructive
            />

            <ConfirmDestructive
                isOpen={Boolean(toRemove)}
                onClose={() => setToRemove(null)}
                onConfirm={confirmRemove}
                title={`Usuń pracownika: ${toRemove?.name ?? ""}`}
                description="Bez wizyt, transakcji i opinii profil zostanie usunięty razem z grafikiem i portfolio. Jeśli pracownik ma historię, profil zostanie zarchiwizowany: zniknie z panelu, strony i rezerwacji, a raporty zachowają dane. Konto logowania zostaje."
                confirmButtonText="Usuń"
                isDestructive
            />
        </div>
    );
}
