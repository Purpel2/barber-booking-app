"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { AlertTriangle, CalendarRange, ChevronLeft, ChevronRight, Copy, Eraser, Loader2, Repeat, Save, Settings2, Undo2 } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import {
    cellKey,
    cellsEqual,
    collisionReason,
    effectiveDay,
    hhmm,
    isoDow,
    monthDays,
    normalizeCell,
    parseHHMM,
    repeatByWeeks,
    shiftMonth,
    splitKey,
    weeklyFallback,
    type PlanCell,
    type PlanCollision,
} from "@/lib/staff/month-plan";
import { getMonthPlanAction, saveMonthPlanAction, type CollisionResolution, type MonthPlanData, type ShiftTemplateItem } from "../month-plan-actions";
import { ShiftTemplatesModal } from "./ShiftTemplatesModal";
import { PlanCollisionsModal } from "./PlanCollisionsModal";

type Tool = { kind: "TEMPLATE"; template: ShiftTemplateItem } | { kind: "OFF" } | { kind: "DEFAULT" } | { kind: "CUSTOM" };

const DOW_SHORT = ["", "Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"];
const short = (m: number) => (m % 60 === 0 ? String(m / 60) : hhmm(m));
const draftKey = (month: string) => `fc:month-plan:${month}`;
const btn = "min-h-11 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const dayLabelFmt = new Intl.DateTimeFormat("pl-PL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

interface Draft {
    checksum: string;
    plan: Record<string, PlanCell>;
}

function readDraft(month: string): Draft | null {
    try {
        const raw = localStorage.getItem(draftKey(month));
        if (!raw) return null;
        const d = JSON.parse(raw) as Draft;
        return d && typeof d.checksum === "string" && d.plan && typeof d.plan === "object" ? d : null;
    } catch {
        return null;
    }
}
function writeDraft(month: string, draft: Draft | null) {
    try {
        if (!draft || Object.keys(draft.plan).length === 0) localStorage.removeItem(draftKey(month));
        else localStorage.setItem(draftKey(month), JSON.stringify(draft));
    } catch {
    }
}

const nextMonthKey = () => {
    const now = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit" }).format(new Date());
    return shiftMonth(now.slice(0, 7), 1);
};

/**
 * „Grafik miesiąca”: barberzy × dni. Narzędzie (szablon zmiany / wolne / grafik stały / własne godziny) „maluje”
 * komórki kliknięciem lub przeciągnięciem; nagłówek dnia — wszyscy barberzy, nazwisko — cały miesiąc barbera.
 * Szkic w przeglądarce (localStorage) do czasu „Zapisz grafik”; zapis tylko odstępstw od grafiku stałego.
 */
export function MonthPlanner() {
    const [month, setMonth] = useState(nextMonthKey);
    const [data, setData] = useState<MonthPlanData | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
    const [plan, setPlan] = useState<Record<string, PlanCell>>({});
    const [history, setHistory] = useState<Record<string, PlanCell>[]>([]);
    const [staleDraft, setStaleDraft] = useState(false);
    const [tool, setTool] = useState<Tool>({ kind: "OFF" });
    const [customStart, setCustomStart] = useState("10:00");
    const [customEnd, setCustomEnd] = useState("18:00");
    const [templatesOpen, setTemplatesOpen] = useState(false);
    const [collisions, setCollisions] = useState<PlanCollision[] | null>(null);
    const [mobileBarber, setMobileBarber] = useState<string | null>(null);
    const [isSaving, startSaving] = useTransition();
    const painting = useRef(false);

    const load = useCallback(
        (m: string, keepPlan = false) => {
            getMonthPlanAction(m).then((res) => {
                if ("error" in res) {
                    setLoadError(res.error);
                    return;
                }
                setLoadError(null);
                setData(res);
                setLoadedMonth(m);
                if (!keepPlan) {
                    const d = readDraft(m);
                    setPlan(d?.plan ?? {});
                    setStaleDraft(Boolean(d && d.checksum !== res.checksum));
                    setHistory([]);
                } else {
                    setStaleDraft(false);
                }
            });
        },
        []
    );

    useEffect(() => {
        load(month);
    }, [month, load]);

    useEffect(() => {
        if (data && loadedMonth === month) writeDraft(month, { checksum: data.checksum, plan });
    }, [plan, data, month, loadedMonth]);

    useEffect(() => {
        const stop = () => (painting.current = false);
        window.addEventListener("pointerup", stop);
        return () => window.removeEventListener("pointerup", stop);
    }, []);

    const days = useMemo(() => monthDays(month), [month]);
    const ready = data && loadedMonth === month;

    const weeklyFor = useCallback(
        (key: string) => {
            const { barberId, date } = splitKey(key);
            return data?.weekly[barberId]?.[isoDow(date)] ?? weeklyFallback(isoDow(date));
        },
        [data]
    );
    const baseCell = useCallback((key: string): PlanCell => data?.cells[key] ?? { kind: "DEFAULT" }, [data]);
    const cellOf = useCallback((key: string): PlanCell => plan[key] ?? baseCell(key), [plan, baseCell]);

    const editable = useCallback((key: string) => Boolean(data) && !data!.dayOff[key] && splitKey(key).date >= (data?.today ?? ""), [data]);

    const changedKeys = useMemo(
        () => Object.keys(plan).filter((k) => !cellsEqual(normalizeCell(plan[k], weeklyFor(k)), normalizeCell(baseCell(k), weeklyFor(k)))),
        [plan, weeklyFor, baseCell]
    );

    const reservationsByKey = useMemo(() => {
        const map = new Map<string, MonthPlanData["reservations"]>();
        for (const r of data?.reservations ?? []) {
            const k = cellKey(r.barberId, r.date);
            map.set(k, [...(map.get(k) ?? []), r]);
        }
        return map;
    }, [data]);

    const draftCollisions = useMemo(() => {
        if (!data) return new Map<string, number>();
        const out = new Map<string, number>();
        for (const k of changedKeys) {
            const day = effectiveDay(cellOf(k), weeklyFor(k), data.opening, isoDow(splitKey(k).date));
            const n = (reservationsByKey.get(k) ?? []).filter((r) => collisionReason(day, r)).length;
            if (n) out.set(k, n);
        }
        return out;
    }, [changedKeys, cellOf, weeklyFor, data, reservationsByKey]);
    const collisionCount = [...draftCollisions.values()].reduce((a, b) => a + b, 0);

    const toolCell = useCallback((): PlanCell | null => {
        if (tool.kind === "OFF") return { kind: "OFF" };
        if (tool.kind === "DEFAULT") return { kind: "DEFAULT" };
        if (tool.kind === "TEMPLATE") return { kind: "SHIFT", startMinute: tool.template.startMinute, endMinute: tool.template.endMinute, breaks: tool.template.breaks, templateId: tool.template.id };
        const s = parseHHMM(customStart);
        const e = parseHHMM(customEnd);
        if (s == null || e == null || e <= s) return null;
        return { kind: "SHIFT", startMinute: s, endMinute: e, breaks: [], templateId: null };
    }, [tool, customStart, customEnd]);

    const applyTo = useCallback(
        (keys: string[]) => {
            const value = toolCell();
            if (!value) return void notify.error("Własne godziny: podaj poprawne „od” i „do”.");
            const target = keys.filter(editable);
            if (!target.length) return;
            setHistory((h) => [...h.slice(-29), plan]);
            setPlan((p) => {
                const next = { ...p };
                for (const k of target) next[k] = value;
                return next;
            });
        },
        [toolCell, editable, plan]
    );

    const replacePlan = (next: Record<string, PlanCell>) => {
        setHistory((h) => [...h.slice(-29), plan]);
        setPlan(next);
    };

    const monthKeysFor = (barberIds: string[]) => barberIds.flatMap((b) => days.map((d) => cellKey(b, d.date)));

    const runRepeat = (weeks: number, fromDay: number) => {
        if (!data) return;
        const ids = data.barbers.map((b) => b.id);
        const combined: Record<string, PlanCell> = {};
        for (const k of monthKeysFor(ids)) combined[k] = cellOf(k);
        const out = repeatByWeeks({ month, barberIds: ids, weeks, fromDate: days[Math.min(fromDay, days.length) - 1].date, plan: combined, previous: data.cells });
        const next = { ...plan };
        for (const [k, v] of Object.entries(out)) {
            if (!k.split("|")[1].startsWith(month) || !editable(k)) continue;
            if (!cellsEqual(v, cellOf(k))) next[k] = v;
        }
        replacePlan(next);
        notify.success(weeks === 4 ? "Skopiowano układ z poprzedniego miesiąca (te same dni tygodnia)." : "Powtórzono układ tygodni 1–2 na resztę miesiąca.");
    };

    const resetAll = () => {
        if (!data) return;
        const next: Record<string, PlanCell> = {};
        for (const k of monthKeysFor(data.barbers.map((b) => b.id))) if (editable(k) && baseCell(k).kind !== "DEFAULT") next[k] = { kind: "DEFAULT" };
        replacePlan(next);
    };

    const discard = () => {
        setPlan({});
        setHistory([]);
        writeDraft(month, null);
        setStaleDraft(false);
    };

    const save = (resolutions?: Record<string, CollisionResolution>) => {
        if (!data) return;
        const payload: Record<string, PlanCell> = {};
        for (const k of changedKeys) payload[k] = plan[k];
        startSaving(async () => {
            const res = await saveMonthPlanAction({ month, checksum: data.checksum, plan: payload, resolutions });
            if (res.success) {
                writeDraft(month, null);
                setCollisions(null);
                setPlan({});
                setHistory([]);
                notify.success(`Grafik zapisany (${res.saved} zmian)${res.notified ? `, powiadomiono klientów: ${res.notified}` : ""}.`);
                res.notifyErrors.forEach((e) => notify.error(e));
                load(month, true);
            } else if (res.code === "COLLISIONS") {
                setCollisions(res.collisions);
            } else if (res.code === "CONFLICT") {
                notify.error(res.error);
                load(month, true);
            } else notify.error(res.error);
        });
    };

    const cellView = (key: string) => {
        const { date } = splitKey(key);
        const cell = cellOf(key);
        const weekly = weeklyFor(key);
        const day = data ? effectiveDay(cell, weekly, data.opening, isoDow(date)) : null;
        const template = cell.kind === "SHIFT" && cell.templateId ? data?.templates.find((t) => t.id === cell.templateId) : undefined;
        const off = data?.dayOff[key];
        const visits = reservationsByKey.get(key)?.length ?? 0;
        const coll = draftCollisions.get(key) ?? 0;
        const changed = changedKeys.includes(key);
        const isDefault = normalizeCell(cell, weekly).kind === "DEFAULT";
        const label = off ? "U" : !day?.isWorking ? "–" : template ? template.shortLabel : `${short(day.startMinute)}–${short(day.endMinute)}`;
        const hours = day?.isWorking ? `${hhmm(day.startMinute)}–${hhmm(day.endMinute)}${day.breaks.length ? `, przerwa ${day.breaks.map((b) => `${hhmm(b.startMinute)}–${hhmm(b.endMinute)}`).join(", ")}` : ""}` : "wolne";
        const desc = `${off ? `urlop (${off})` : `${template ? `${template.name} ` : isDefault ? "grafik stały " : ""}${hours}`}${day?.clamped ? ", przycięte do godzin salonu" : ""}${visits ? `, wizyty: ${visits}` : ""}${coll ? `, poza grafikiem: ${coll}` : ""}${changed ? ", niezapisane" : ""}`;
        return { label, desc, template, off, visits, coll, changed, isDefault, day };
    };

    const renderCell = (barberId: string, barberName: string, date: string) => {
        const key = cellKey(barberId, date);
        const v = cellView(key);
        const can = editable(key);
        return (
            <button
                type="button"
                disabled={!can}
                data-cell={key}
                data-changed={v.changed || undefined}
                aria-label={`${barberName}, ${dayLabelFmt.format(new Date(`${date}T12:00:00Z`))}: ${v.desc}`}
                title={v.desc}
                onPointerDown={(e) => {
                    if (!can) return;
                    e.preventDefault();
                    painting.current = true;
                    applyTo([key]);
                }}
                onPointerEnter={() => {
                    if (painting.current && can) applyTo([key]);
                }}
                onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        applyTo([key]);
                    }
                }}
                className={`relative w-full min-w-11 h-11 rounded-lg text-xs font-bold tabular-nums leading-none border transition-colors select-none touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    v.off
                        ? "bg-surface-container-high/40 border-transparent text-on-surface-variant cursor-not-allowed"
                        : !can
                          ? "bg-surface-container-lowest border-transparent text-on-surface-variant/60 cursor-not-allowed"
                          : v.coll
                            ? "border-danger bg-danger-bg text-danger-fg cursor-pointer"
                            : v.isDefault
                              ? "border-surface-container-high bg-surface-container-lowest text-on-surface-variant cursor-pointer hover:border-primary/50"
                              : "border-surface-container-highest bg-surface-container-high text-on-surface cursor-pointer hover:border-primary/50"
                }`}
                style={v.template && !v.off && !v.coll ? { boxShadow: `inset 0 -3px 0 ${v.template.color}` } : undefined}
            >
                {v.label}
                {v.changed && <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-primary" aria-hidden />}
                {v.visits > 0 && <span className="absolute bottom-0.5 right-1 text-xs font-black leading-none text-on-surface-variant" aria-hidden>{v.visits}</span>}
                {v.day?.clamped && <span className="absolute top-0.5 left-0.5 w-1.5 h-1.5 rounded-full bg-warning" aria-hidden />}
            </button>
        );
    };

    if (loadError) return <p className="text-sm text-danger-fg">{loadError}</p>;

    const toolBtn = (active: boolean) => `${btn} border ${active ? "bg-primary text-on-primary border-primary" : "bg-surface-input border-surface-container-high text-on-surface"}`;
    const isTool = (t: Tool) => (t.kind === "TEMPLATE" && tool.kind === "TEMPLATE" ? t.template.id === tool.template.id : t.kind === tool.kind);
    const monthLabel = new Intl.DateTimeFormat("pl-PL", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-15T12:00:00Z`));
    const mobileId = mobileBarber ?? data?.barbers[0]?.id ?? null;

    return (
        <section className="space-y-4 min-w-0" aria-label="Grafik miesiąca" data-testid="month-planner">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                    <button type="button" onClick={() => setMonth((m) => shiftMonth(m, -1))} className={`${btn} min-w-11 bg-surface-input border border-surface-container-high text-on-surface`} aria-label="Poprzedni miesiąc">
                        <ChevronLeft className="w-4 h-4" aria-hidden />
                    </button>
                    <h2 className="min-w-40 text-center text-sm font-bold text-on-surface capitalize" aria-live="polite">
                        {monthLabel}
                    </h2>
                    <button type="button" onClick={() => setMonth((m) => shiftMonth(m, 1))} className={`${btn} min-w-11 bg-surface-input border border-surface-container-high text-on-surface`} aria-label="Następny miesiąc">
                        <ChevronRight className="w-4 h-4" aria-hidden />
                    </button>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={!ready} onClick={() => runRepeat(4, 1)} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                        <Copy className="w-4 h-4 text-primary" aria-hidden /> Skopiuj z poprzedniego miesiąca
                    </button>
                    <button type="button" disabled={!ready} onClick={() => runRepeat(2, 15)} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                        <Repeat className="w-4 h-4 text-primary" aria-hidden /> Powtórz tygodnie 1–2
                    </button>
                    <button type="button" disabled={!ready} onClick={resetAll} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                        <Eraser className="w-4 h-4 text-primary" aria-hidden /> Wszystko wg grafiku stałego
                    </button>
                    <button type="button" disabled={!ready} onClick={() => setTemplatesOpen(true)} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                        <Settings2 className="w-4 h-4 text-primary" aria-hidden /> Szablony zmian
                    </button>
                </div>
            </div>

            <div className="rounded-2xl border border-surface-container-high bg-surface-container p-3 space-y-2">
                <p className="text-xs text-on-surface-variant">
                    Wybierz zmianę i kliknij (lub przeciągnij) po dniach. Nagłówek dnia — wszyscy barberzy, imię — cały miesiąc barbera.
                </p>
                <div role="radiogroup" aria-label="Narzędzie" className="flex flex-wrap items-center gap-2">
                    {data?.templates.map((t) => (
                        <button key={t.id} type="button" role="radio" aria-checked={isTool({ kind: "TEMPLATE", template: t })} onClick={() => setTool({ kind: "TEMPLATE", template: t })} className={toolBtn(isTool({ kind: "TEMPLATE", template: t }))}>
                            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: t.color }} aria-hidden />
                            {t.name} <span className="tabular-nums font-semibold">{hhmm(t.startMinute)}–{hhmm(t.endMinute)}</span>
                        </button>
                    ))}
                    <button type="button" role="radio" aria-checked={tool.kind === "OFF"} onClick={() => setTool({ kind: "OFF" })} className={toolBtn(tool.kind === "OFF")}>
                        Wolne
                    </button>
                    <button type="button" role="radio" aria-checked={tool.kind === "DEFAULT"} onClick={() => setTool({ kind: "DEFAULT" })} className={toolBtn(tool.kind === "DEFAULT")}>
                        Grafik stały
                    </button>
                    <button type="button" role="radio" aria-checked={tool.kind === "CUSTOM"} onClick={() => setTool({ kind: "CUSTOM" })} className={toolBtn(tool.kind === "CUSTOM")}>
                        Własne godziny
                    </button>
                    {tool.kind === "CUSTOM" && (
                        <span className="inline-flex items-center gap-1">
                            <input type="time" step={900} value={customStart} onChange={(e) => setCustomStart(e.target.value)} aria-label="Własne godziny od" className="min-h-11 bg-surface-input border border-surface-container-high text-on-surface text-xs rounded-xl px-2 outline-none focus:border-primary tabular-nums" />
                            –
                            <input type="time" step={900} value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} aria-label="Własne godziny do" className="min-h-11 bg-surface-input border border-surface-container-high text-on-surface text-xs rounded-xl px-2 outline-none focus:border-primary tabular-nums" />
                        </span>
                    )}
                </div>
            </div>

            {staleDraft && (
                <p role="status" className="rounded-xl border border-warning-border bg-warning-bg p-3 text-xs text-warning-fg">
                    Masz szkic z wcześniejszej sesji, a grafik w bazie zmienił się od tego czasu. Zmiany ze szkicu zostaną nałożone na aktualny grafik — sprawdź je przed zapisem.
                </p>
            )}

            {!ready ? (
                <p className="text-sm text-on-surface-variant inline-flex items-center gap-2 py-6">
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Wczytuję grafik…
                </p>
            ) : (
                <>
                    <div className="hidden lg:block rounded-2xl border border-surface-container-high bg-surface-container overflow-x-auto">
                        <table className="border-separate border-spacing-1 text-xs" data-testid="month-grid">
                            <thead>
                                <tr>
                                    <th scope="col" className="sticky left-0 z-10 bg-surface-container text-left px-2 text-on-surface-variant font-bold min-w-32">
                                        Barber
                                    </th>
                                    {days.map((d) => (
                                        <th key={d.date} scope="col" className="p-0">
                                            <button
                                                type="button"
                                                onClick={() => applyTo(data!.barbers.map((b) => cellKey(b.id, d.date)))}
                                                aria-label={`Zastosuj do wszystkich barberów: ${dayLabelFmt.format(new Date(`${d.date}T12:00:00Z`))}`}
                                                className={`w-full min-w-11 min-h-11 rounded-lg flex flex-col items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                                    d.date === data!.today ? "bg-primary/20 text-primary" : d.isWeekend ? "bg-surface-container-high text-on-surface" : "text-on-surface-variant hover:bg-surface-container-high"
                                                }`}
                                            >
                                                <span className="font-black tabular-nums">{d.day}</span>
                                                <span className="text-xs font-semibold">{DOW_SHORT[d.dayOfWeek]}</span>
                                            </button>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {data!.barbers.map((b) => (
                                    <tr key={b.id}>
                                        <th scope="row" className="sticky left-0 z-10 bg-surface-container p-0 text-left">
                                            <button
                                                type="button"
                                                onClick={() => applyTo(days.map((d) => cellKey(b.id, d.date)))}
                                                aria-label={`Zastosuj do całego miesiąca: ${b.name}`}
                                                className="w-full min-h-11 px-2 rounded-lg text-xs font-bold text-on-surface text-left truncate cursor-pointer hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                            >
                                                {b.name}
                                            </button>
                                        </th>
                                        {days.map((d) => (
                                            <td key={d.date} className="p-0">
                                                {renderCell(b.id, b.name, d.date)}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="lg:hidden space-y-3">
                        <label className="block text-xs font-bold text-on-surface">
                            Barber
                            <select
                                value={mobileId ?? ""}
                                onChange={(e) => setMobileBarber(e.target.value)}
                                className="mt-1 w-full min-h-11 bg-surface-input border border-surface-container-high text-on-surface text-sm rounded-xl px-3 outline-none focus:border-primary"
                            >
                                {data!.barbers.map((b) => (
                                    <option key={b.id} value={b.id}>
                                        {b.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {mobileId &&
                                days.map((d) => (
                                    <li key={d.date} className={`flex items-center gap-3 rounded-xl border border-surface-container-high p-2 ${d.isWeekend ? "bg-surface-container-high/40" : "bg-surface-container"}`}>
                                        <span className="w-14 shrink-0 text-xs font-bold text-on-surface tabular-nums">
                                            {d.day} {DOW_SHORT[d.dayOfWeek]}
                                        </span>
                                        <span className="flex-1 min-w-0">
                                            {renderCell(mobileId, data!.barbers.find((b) => b.id === mobileId)?.name ?? "", d.date)}
                                        </span>
                                    </li>
                                ))}
                        </ul>
                    </div>

                    <p className="text-xs text-on-surface-variant flex flex-wrap gap-x-4 gap-y-1">
                        <span>Szary tekst — grafik stały (bez wyjątku)</span>
                        <span>U — urlop</span>
                        <span>– — wolne</span>
                        <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-primary" aria-hidden /> niezapisane</span>
                        <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-warning" aria-hidden /> przycięte do godzin salonu</span>
                        <span>liczba w rogu — wizyty</span>
                    </p>
                </>
            )}

            <div className="sticky bottom-0 z-20 rounded-2xl border border-surface-container-high bg-surface-container-high/95 backdrop-blur p-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-on-surface" aria-live="polite">
                    <CalendarRange className="w-4 h-4 inline mr-1 text-primary" aria-hidden />
                    Zmienione dni: <strong className="tabular-nums">{changedKeys.length}</strong>
                    {collisionCount > 0 && (
                        <span className="ml-3 text-danger-fg font-bold inline-flex items-center gap-1">
                            <AlertTriangle className="w-4 h-4" aria-hidden /> wizyty poza grafikiem: {collisionCount}
                        </span>
                    )}
                </p>
                <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={!history.length} onClick={() => { setPlan(history[history.length - 1]); setHistory((h) => h.slice(0, -1)); }} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                        <Undo2 className="w-4 h-4" aria-hidden /> Cofnij
                    </button>
                    <button type="button" disabled={!changedKeys.length} onClick={discard} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                        Odrzuć szkic
                    </button>
                    <button type="button" disabled={!changedKeys.length || isSaving} onClick={() => save()} className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}>
                        <Save className="w-4 h-4" aria-hidden /> {isSaving ? "Zapisywanie…" : "Zapisz grafik"}
                    </button>
                </div>
            </div>

            {templatesOpen && data && (
                <ShiftTemplatesModal
                    templates={data.templates}
                    onClose={() => setTemplatesOpen(false)}
                    onChanged={(next) => {
                        setData({ ...data, templates: next });
                        if (tool.kind === "TEMPLATE" && !next.some((t) => t.id === tool.template.id)) setTool({ kind: "OFF" });
                    }}
                />
            )}
            {collisions && data && (
                <PlanCollisionsModal
                    collisions={collisions}
                    barbers={data.barbers}
                    onClose={() => setCollisions(null)}
                    onMoved={() => load(month, true)}
                    onResolved={(resolutions) => save(resolutions)}
                />
            )}
        </section>
    );
}
