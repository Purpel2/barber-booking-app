"use client";

import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { useState, useTransition } from "react";
import { Ban, CheckCircle2, Plus, Save, Tag, Trash2, TrendingUp, User, Wallet, X } from "lucide-react";
import { Modal } from "@/lib/ui/Modal";
import { notify } from "@/lib/ui/notify";
import { formatPLN } from "@/lib/format";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive";
import type { UserProfile360Data } from "../../actions";
import {
    addClientBarberRestrictionAction,
    getBarbersListForRestrictions,
    removeClientBarberRestrictionAction,
    updateClientTagsAndPreferencesAction,
    updateUserTechnicalNotes,
} from "../../actions";
import { btn, card, field, fmtDate, fmtDateTime } from "./format";
import { CUT_FORMULA_FIELDS, CUT_FORMULA_LABELS, isCutFormulaEmpty, type ClientCutProfileView } from "@/lib/clients/cut-profile";

/** Formuła strzyżenia klienta z „Mojego fotela”, tylko do odczytu (edytują ją barberzy przy fotelu). */
function CutFormulaCard({ formula }: { formula: ClientCutProfileView | null }) {
    const empty = !formula || isCutFormulaEmpty(formula);
    return (
        <section className={card} aria-labelledby="cut-formula-h">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
                <h3 id="cut-formula-h" className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Formuła strzyżenia</h3>
                {formula?.updatedAt && (
                    <p className="text-xs text-on-surface-variant">
                        Ostatnio: {fmtDateTime(formula.updatedAt)}
                        {formula.updatedByName ? ` · ${formula.updatedByName}` : ""}
                    </p>
                )}
            </div>
            {empty ? (
                <p className="text-sm text-on-surface-variant">Brak zapisanej formuły – barber uzupełni ją po wizycie w widoku „Mój fotel”.</p>
            ) : (
                <dl className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-2">
                    {CUT_FORMULA_FIELDS.filter((f) => formula?.[f]).map((f) => (
                        <div key={f} className={f === "notes" ? "sm:col-span-2 xl:col-span-3" : undefined}>
                            <dt className="text-xs text-on-surface-variant">{CUT_FORMULA_LABELS[f]}</dt>
                            <dd className="text-sm font-semibold text-on-surface whitespace-pre-line wrap-break-word">{formula?.[f]}</dd>
                        </div>
                    ))}
                </dl>
            )}
        </section>
    );
}

const TAG_PRESETS = ["Punktualny", "Wymagający", "Cisza podczas wizyty", "Styl Fade", "Broda", "Alergia na kosmetyki", "Częsty klient", "Polecony"];

type SetProfile = React.Dispatch<React.SetStateAction<UserProfile360Data>>;

/** Podgląd i dane: metryki, rytm wizyt, tagi, preferencje, notatki, wykluczenia barberów. */
export function OverviewTab({ profile, setProfile }: { profile: UserProfile360Data; setProfile: SetProfile }) {
    const { metrics, retention } = profile;
    const stats = [
        ...(metrics.totalSpent !== null ? [{ icon: Wallet, label: "Wartość klienta", value: formatPLN(metrics.totalSpent) }] : []),
        { icon: CheckCircle2, label: "Zrealizowane wizyty", value: String(metrics.completedVisits) },
        ...(metrics.averageSpend !== null ? [{ icon: TrendingUp, label: "Średni koszyk", value: formatPLN(metrics.averageSpend) }] : []),
        { icon: User, label: "Ulubiony barber", value: metrics.favoriteBarberName ?? "–" },
    ];
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {stats.map((s) => (
                    <div key={s.label} className={card}>
                        <p className="text-xs text-on-surface-variant flex items-center gap-1.5"><s.icon className="w-4 h-4 text-primary" aria-hidden />{s.label}</p>
                        <p className="text-lg font-bold text-on-surface mt-1 truncate">{s.value}</p>
                    </div>
                ))}
            </div>

            <CutFormulaCard formula={profile.cutProfile} />

            <section className={`${card} grid grid-cols-1 sm:grid-cols-3 gap-3`} aria-label="Rytm wizyt">
                <div>
                    <p className="text-xs text-on-surface-variant">Ostatnia wizyta</p>
                    <p className="text-sm font-bold text-on-surface">{retention.lastVisitAt ? `${fmtDate(retention.lastVisitAt)} · ${retention.daysSinceLastVisit} dni temu` : "Brak"}</p>
                </div>
                <div>
                    <p className="text-xs text-on-surface-variant">Następna wizyta</p>
                    <p className="text-sm font-bold text-on-surface">{retention.nextVisitAt ? fmtDateTime(retention.nextVisitAt) : "Nieumówiona"}</p>
                </div>
                <div>
                    <p className="text-xs text-on-surface-variant">Typowy odstęp</p>
                    <p className="text-sm font-bold text-on-surface">{retention.usualGapDays ? `${retention.usualGapDays} dni` : "Za mało wizyt"}</p>
                    {retention.isDueForRebook && (
                        <StatusBadge tone="warning" className="mt-1">Do ponownego umówienia</StatusBadge>
                    )}
                </div>
            </section>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                <PreferencesCard profile={profile} setProfile={setProfile} />
                <RestrictionsCard profile={profile} setProfile={setProfile} />
            </div>
        </div>
    );
}

function PreferencesCard({ profile, setProfile }: { profile: UserProfile360Data; setProfile: SetProfile }) {
    const [tags, setTags] = useState<string[]>(profile.tags);
    const [tagInput, setTagInput] = useState("");
    const [prefs, setPrefs] = useState({
        favoriteDrink: profile.preferences?.favoriteDrink ?? "",
        hairStyle: profile.preferences?.hairStyle ?? "",
        allergies: profile.preferences?.allergies ?? "",
        notes: profile.preferences?.notes ?? "",
    });
    const [notes, setNotes] = useState(profile.technicalNotes ?? "");
    const [isPending, startTransition] = useTransition();

    const addTag = (t?: string) => {
        const v = (t ?? tagInput).trim();
        if (!v || tags.includes(v)) return;
        setTags((p) => [...p, v]);
        setTagInput("");
    };

    const save = () =>
        startTransition(async () => {
            const [a, b] = await Promise.all([updateClientTagsAndPreferencesAction(profile.id, { tags, preferences: prefs }), updateUserTechnicalNotes(profile.id, notes)]);
            const err = a.error ?? b.error;
            if (err) return void notify.error(err);
            notify.success("Zapisano dane klienta.");
            setProfile((p) => ({ ...p, tags, preferences: prefs, technicalNotes: notes }));
        });

    const prefFields: { key: keyof typeof prefs; label: string; placeholder: string }[] = [
        { key: "hairStyle", label: "Styl / technika", placeholder: "np. skin fade od 0, góra teksturowana" },
        { key: "favoriteDrink", label: "Napój", placeholder: "np. espresso" },
        { key: "allergies", label: "Alergie i uczulenia", placeholder: "np. alkohol w aftershave" },
    ];

    return (
        <section className={`${card} xl:col-span-2 space-y-4`} aria-labelledby="prefs-h">
            <div className="flex items-center justify-between gap-2">
                <h2 id="prefs-h" className="text-sm font-bold text-on-surface">Preferencje i notatki</h2>
                <button type="button" onClick={save} disabled={isPending} className={`${btn} bg-primary text-on-primary`}>
                    <Save className="w-4 h-4" aria-hidden /> {isPending ? "Zapisywanie…" : "Zapisz"}
                </button>
            </div>

            <div className="space-y-2">
                <p className="text-xs font-bold text-on-surface flex items-center gap-1.5"><Tag className="w-4 h-4 text-primary" aria-hidden />Tagi</p>
                <div className="flex flex-wrap gap-1.5">
                    {tags.map((t) => (
                        <span key={t} className="inline-flex items-center gap-1 pl-2.5 rounded-xl text-xs font-bold bg-primary/10 text-primary border border-primary/30">
                            {t}
                            <button type="button" onClick={() => setTags((p) => p.filter((x) => x !== t))} className="min-h-11 min-w-11 inline-flex items-center justify-center cursor-pointer" aria-label={`Usuń tag ${t}`}>
                                <X className="w-3.5 h-3.5" aria-hidden />
                            </button>
                        </span>
                    ))}
                    {tags.length === 0 && <span className="text-xs text-on-surface-variant">Brak tagów.</span>}
                </div>
                <div className="flex gap-2">
                    <input
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                e.preventDefault();
                                addTag();
                            }
                        }}
                        placeholder="Nowy tag"
                        aria-label="Nowy tag"
                        className={field}
                    />
                    <button type="button" onClick={() => addTag()} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface shrink-0`} aria-label="Dodaj tag">
                        <Plus className="w-4 h-4" aria-hidden />
                    </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {TAG_PRESETS.filter((t) => !tags.includes(t)).map((t) => (
                        <button key={t} type="button" onClick={() => addTag(t)} className="min-h-11 px-2.5 rounded-xl text-xs border border-dashed border-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer">
                            + {t}
                        </button>
                    ))}
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {prefFields.map((f) => (
                    <label key={f.key} className="text-xs font-bold text-on-surface block">
                        {f.label}
                        <input value={prefs[f.key]} onChange={(e) => setPrefs({ ...prefs, [f.key]: e.target.value })} placeholder={f.placeholder} className={`${field} mt-1`} />
                    </label>
                ))}
            </div>
            <label className="text-xs font-bold text-on-surface block">
                Notatki stałe (widoczne dla personelu)
                <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={4}
                    placeholder="Ustalenia, uwagi recepcji, stałe instrukcje"
                    className="w-full mt-1 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl p-3 outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
            </label>
        </section>
    );
}

function RestrictionsCard({ profile, setProfile }: { profile: UserProfile360Data; setProfile: SetProfile }) {
    const [open, setOpen] = useState(false);
    const [barbers, setBarbers] = useState<{ id: string; name: string }[]>([]);
    const [barberId, setBarberId] = useState("");
    const [reason, setReason] = useState("");
    const [toDelete, setToDelete] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();

    const openModal = async () => {
        setOpen(true);
        if (barbers.length === 0) {
            const list = await getBarbersListForRestrictions();
            setBarbers(list);
            if (list[0]) setBarberId(list[0].id);
        }
    };

    const add = () =>
        startTransition(async () => {
            if (!barberId) return void notify.error("Wybierz barbera.");
            const res = await addClientBarberRestrictionAction(profile.id, barberId, reason);
            if (res.error || !res.restriction) return void notify.error(res.error ?? "Nie udało się dodać wykluczenia.");
            const restriction = res.restriction;
            setProfile((p) => ({ ...p, restrictions: [...p.restrictions.filter((r) => r.barberId !== barberId), restriction] }));
            notify.success("Dodano wykluczenie.");
            setOpen(false);
            setReason("");
        });

    const remove = async () => {
        if (!toDelete) return;
        const id = toDelete;
        setToDelete(null);
        const res = await removeClientBarberRestrictionAction(id, profile.id);
        if (res.error) return void notify.error(res.error);
        setProfile((p) => ({ ...p, restrictions: p.restrictions.filter((r) => r.id !== id) }));
        notify.success("Usunięto wykluczenie.");
    };

    return (
        <section className={`${card} space-y-3`} aria-labelledby="restr-h">
            <div className="flex items-center justify-between gap-2">
                <h2 id="restr-h" className="text-sm font-bold text-on-surface flex items-center gap-1.5"><Ban className="w-4 h-4 text-danger" aria-hidden />Nie umawiać do</h2>
                <button type="button" onClick={openModal} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`} aria-label="Dodaj wykluczenie barbera">
                    <Plus className="w-4 h-4" aria-hidden />
                </button>
            </div>
            {profile.restrictions.length === 0 ? (
                <p className="text-xs text-on-surface-variant">Brak wykluczeń – klient może być umówiony do każdego barbera.</p>
            ) : (
                <ul className="space-y-2">
                    {profile.restrictions.map((r) => (
                        <li key={r.id} className="flex items-start justify-between gap-2 rounded-xl border border-danger-border bg-danger-bg p-2.5">
                            <div className="min-w-0 text-xs">
                                <p className="font-bold text-danger-fg">{r.barberName}</p>
                                {r.reason && <p className="text-on-surface-variant wrap-break-word">{r.reason}</p>}
                            </div>
                            <button type="button" onClick={() => setToDelete(r.id)} disabled={isPending} className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-danger cursor-pointer" aria-label={`Usuń wykluczenie: ${r.barberName}`}>
                                <Trash2 className="w-4 h-4" aria-hidden />
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            <Modal
                isOpen={open}
                onClose={() => setOpen(false)}
                title="Wyklucz barbera"
                size="sm"
                footer={
                    <div className="flex justify-end gap-2 w-full">
                        <button type="button" onClick={() => setOpen(false)} className="min-h-11 px-4 rounded-xl text-xs bg-surface-input border border-surface-container-high text-on-surface-variant cursor-pointer">Anuluj</button>
                        <button type="button" onClick={add} disabled={isPending || !barberId} className="inline-flex min-h-11 px-4 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary disabled:opacity-50 cursor-pointer transition-colors items-center justify-center">Dodaj</button>
                    </div>
                }
            >
                <div className="space-y-3">
                    <label className="text-xs font-bold text-on-surface block">
                        Barber
                        <select value={barberId} onChange={(e) => setBarberId(e.target.value)} className={`${field} mt-1`}>
                            {barbers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                        </select>
                    </label>
                    <label className="text-xs font-bold text-on-surface block">
                        Powód (wewnętrzny)
                        <input value={reason} onChange={(e) => setReason(e.target.value)} className={`${field} mt-1`} />
                    </label>
                </div>
            </Modal>
            <ConfirmDestructive isOpen={Boolean(toDelete)} onClose={() => setToDelete(null)} onConfirm={remove} title="Usunąć wykluczenie?" description="Klient będzie mógł zostać umówiony do tego barbera." confirmButtonText="Usuń" isDestructive />
        </section>
    );
}
