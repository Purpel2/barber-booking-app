"use client";

import { useMemo, useState, useTransition } from "react";
import { Mail, Plus, Shuffle, TicketPercent, ToggleLeft, ToggleRight, Trash2, UserRound } from "lucide-react";
import Link from "next/link";
import { PageHeader, Modal, StatusBadge, EmptyState } from "@/app/admin/_kit/ui";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive";
import { notify } from "@/lib/ui/notify";
import { fieldClass } from "@/lib/ui/field-styles";
import {
    DISCOUNT_STATUS_LABEL,
    describeDiscount,
    discountCodeStatus,
    generateDiscountCode,
    type DiscountCodeKindValue,
    type DiscountCodeStatus,
    type DiscountCodeType,
} from "@/lib/discount-codes/core";
import {
    createDiscountCodeAction,
    deleteDiscountCodeAction,
    searchCodeOwnersAction,
    sendDiscountCodeEmailAction,
    setDiscountCodeActiveAction,
    type AdminDiscountCode,
} from "./actions";
import { CopyCodeButton } from "./_components/CopyCodeButton";

type Filter = "ALL" | "ACTIVE" | "PERSONAL" | "ENDED";

const STATUS_TONE: Record<DiscountCodeStatus, "success" | "muted" | "warning" | "danger" | "neutral"> = {
    ACTIVE: "success",
    INACTIVE: "muted",
    SCHEDULED: "warning",
    EXPIRED: "neutral",
    EXHAUSTED: "danger",
};

const fmtDay = (iso: string | null) => (iso ? new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso)) : null);
const todayKey = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date());
const btn = "min-h-11 px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const label = "text-xs font-bold text-on-surface space-y-1 block";

interface FormState {
    kind: DiscountCodeKindValue;
    code: string;
    discountType: DiscountCodeType;
    value: string;
    maxUses: string;
    perUserLimit: string;
    validFrom: string;
    validUntil: string;
    description: string;
    owner: { id: string; fullName: string; email: string | null } | null;
}

const EMPTY_FORM = (): FormState => ({
    kind: "GENERAL",
    code: "",
    discountType: "PERCENTAGE",
    value: "10",
    maxUses: "50",
    perUserLimit: "1",
    validFrom: todayKey(),
    validUntil: "",
    description: "",
    owner: null,
});

/** lista kodów, tworzenie (ręczne / losowe), limity, ważność, wyłączanie. */
export default function DiscountCodesClient({ initialCodes }: { initialCodes: AdminDiscountCode[] }) {
    const [codes, setCodes] = useState(initialCodes);
    const [filter, setFilter] = useState<Filter>("ALL");
    const [form, setForm] = useState<FormState | null>(null);
    const [toDelete, setToDelete] = useState<AdminDiscountCode | null>(null);
    const [ownerQuery, setOwnerQuery] = useState("");
    const [ownerHits, setOwnerHits] = useState<{ id: string; fullName: string; email: string | null }[]>([]);
    const [isPending, startTransition] = useTransition();

    const rows = useMemo(() => {
        const now = new Date();
        return codes
            .map((c) => ({ ...c, status: discountCodeStatus(c, now) }))
            .filter((c) =>
                filter === "ALL" ? true : filter === "ACTIVE" ? c.status === "ACTIVE" : filter === "PERSONAL" ? c.kind === "PERSONAL" : c.status === "EXPIRED" || c.status === "EXHAUSTED" || c.status === "INACTIVE"
            );
    }, [codes, filter]);

    const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

    const save = () => {
        if (!form) return;
        startTransition(async () => {
            const res = await createDiscountCodeAction({
                kind: form.kind,
                code: form.code,
                userId: form.owner?.id ?? null,
                discountType: form.discountType,
                value: Number(form.value.replace(",", ".")),
                maxUses: form.kind === "PERSONAL" ? 1 : form.maxUses.trim() ? Number(form.maxUses) : null,
                perUserLimit: Number(form.perUserLimit || "1"),
                validFrom: form.validFrom || null,
                validUntil: form.validUntil || null,
                description: form.description,
            });
            if (res.error || !res.data) return void notify.error(res.error ?? "Nie udało się zapisać kodu.");
            setCodes((c) => [res.data!, ...c]);
            setForm(null);
            notify.success(`Kod ${res.data.code} utworzony.`);
        });
    };

    const toggle = (c: AdminDiscountCode) =>
        startTransition(async () => {
            const res = await setDiscountCodeActiveAction(c.id, !c.isActive);
            if (res.error) return void notify.error(res.error);
            setCodes((list) => list.map((x) => (x.id === c.id ? { ...x, isActive: !c.isActive } : x)));
        });

    const sendByEmail = (c: AdminDiscountCode) =>
        startTransition(async () => {
            const res = await sendDiscountCodeEmailAction(c.id);
            if (res.error) return void notify.error(res.error);
            notify.success(`Kod ${c.code} wysłany${res.sentTo ? ` na ${res.sentTo}` : ""}.`);
        });

    const findOwners = (q: string) => {
        setOwnerQuery(q);
        if (q.trim().length < 3) return setOwnerHits([]);
        startTransition(async () => setOwnerHits(await searchCodeOwnersAction(q)));
    };

    const FILTERS: [Filter, string][] = [
        ["ALL", "Wszystkie"],
        ["ACTIVE", "Aktywne"],
        ["PERSONAL", "Dedykowane"],
        ["ENDED", "Zakończone"],
    ];

    return (
        <div className="space-y-4 pb-12 min-w-0">
            <PageHeader
                title="Kody rabatowe"
                subtitle="Kody do rezerwacji online: ogólne z limitem użyć i dedykowane klientom. Anulowana wizyta zwalnia użycie."
                actions={
                    <button type="button" onClick={() => setForm(EMPTY_FORM())} className={`${btn} bg-primary text-on-primary`}>
                        <Plus className="w-4 h-4" aria-hidden /> Nowy kod
                    </button>
                }
            />

            <div role="radiogroup" aria-label="Filtr kodów" className="flex gap-2 overflow-x-auto pb-1">
                {FILTERS.map(([id, text]) => (
                    <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={filter === id}
                        onClick={() => setFilter(id)}
                        className={`${btn} whitespace-nowrap ${filter === id ? "bg-primary text-on-primary" : "bg-surface-container border border-surface-container-high text-on-surface-variant"}`}
                    >
                        {text}
                    </button>
                ))}
            </div>

            {rows.length === 0 ? (
                <EmptyState title="Brak kodów" description="Utwórz pierwszy kod przyciskiem „Nowy kod”." />
            ) : (
                <ul className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-3" data-testid="discount-code-list">
                    {rows.map((c) => (
                        <li key={c.id} className="rounded-2xl border border-surface-container-high bg-surface-container p-4 space-y-3 min-w-0">
                            <div className="flex items-start justify-between gap-2 min-w-0">
                                <div className="min-w-0">
                                    <p className="text-base font-bold text-on-surface tracking-wider break-all">{c.code}</p>
                                    <p className="text-xs text-on-surface-variant">
                                        {describeDiscount(c.discountType, c.value)} · {c.kind === "PERSONAL" ? "dedykowany" : "ogólny"}
                                    </p>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                    <StatusBadge tone={STATUS_TONE[c.status]}>{DISCOUNT_STATUS_LABEL[c.status]}</StatusBadge>
                                    <CopyCodeButton code={c.code} />
                                </div>
                            </div>
                            <dl className="grid grid-cols-2 gap-2 text-xs">
                                <div>
                                    <dt className="text-on-surface-variant">Użycia</dt>
                                    <dd className="font-semibold text-on-surface tabular-nums">
                                        {c.usedCount}/{c.maxUses ?? "∞"}
                                        {c.perUserLimit > 1 ? ` · ${c.perUserLimit}× na klienta` : ""}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-on-surface-variant">Ważność</dt>
                                    <dd className="font-semibold text-on-surface tabular-nums">
                                        {fmtDay(c.validFrom) ?? "od razu"} – {fmtDay(c.validUntil) ?? "bez końca"}
                                    </dd>
                                </div>
                                {c.userId && (
                                    <div className="col-span-2">
                                        <dt className="text-on-surface-variant">Klient</dt>
                                        <dd>
                                            <Link href={`/admin/users/${c.userId}`} className="min-h-11 inline-flex items-center gap-1.5 font-semibold text-primary hover:underline">
                                                <UserRound className="w-3.5 h-3.5" aria-hidden /> {c.userName ?? "Klient"}
                                            </Link>
                                        </dd>
                                    </div>
                                )}
                                {c.description && <p className="col-span-2 text-on-surface-variant wrap-break-word">{c.description}</p>}
                            </dl>
                            <div className="flex flex-wrap justify-end gap-2">
                                {c.kind === "PERSONAL" && c.status === "ACTIVE" && (
                                    <button type="button" onClick={() => sendByEmail(c)} disabled={isPending} className={`${btn} border border-surface-container-high text-on-surface`}>
                                        <Mail className="w-4 h-4 text-primary" aria-hidden /> Wyślij e-mailem
                                    </button>
                                )}
                                <button type="button" onClick={() => toggle(c)} disabled={isPending} className={`${btn} border border-surface-container-high text-on-surface`}>
                                    {c.isActive ? <ToggleRight className="w-4 h-4 text-success-fg" aria-hidden /> : <ToggleLeft className="w-4 h-4" aria-hidden />}
                                    {c.isActive ? "Wyłącz" : "Włącz"}
                                </button>
                                {c.usedCount === 0 && (
                                    <button type="button" onClick={() => setToDelete(c)} disabled={isPending} aria-label={`Usuń kod ${c.code}`} className={`${btn} border border-danger/40 text-danger-fg`}>
                                        <Trash2 className="w-4 h-4" aria-hidden /> Usuń
                                    </button>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            {form && (
                <Modal
                    isOpen
                    guardUnsavedChanges
                    onClose={() => !isPending && setForm(null)}
                    title="Nowy kod rabatowy"
                    icon={<TicketPercent className="w-5 h-5 text-primary" />}
                    size="md"
                    footer={
                        <div className="flex justify-end gap-2 w-full">
                            <button type="button" onClick={() => setForm(null)} disabled={isPending} className={`${btn} border border-surface-container-high text-on-surface`}>
                                Anuluj
                            </button>
                            <button type="button" onClick={save} disabled={isPending || (form.kind === "PERSONAL" && !form.owner)} className={`${btn} bg-primary text-on-primary`} data-testid="discount-code-save">
                                {isPending ? "Zapisywanie…" : "Utwórz kod"}
                            </button>
                        </div>
                    }
                >
                    <div className="space-y-4">
                        <div role="radiogroup" aria-label="Rodzaj kodu" className="grid grid-cols-2 gap-1 rounded-xl border border-surface-container-high bg-surface-container-lowest p-1">
                            {(
                                [
                                    ["GENERAL", "Ogólny (dla każdego)"],
                                    ["PERSONAL", "Dedykowany klientowi"],
                                ] as const
                            ).map(([id, text]) => (
                                <button
                                    key={id}
                                    type="button"
                                    role="radio"
                                    aria-checked={form.kind === id}
                                    onClick={() => set("kind", id)}
                                    className={`min-h-11 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${form.kind === id ? "bg-primary text-on-primary" : "text-on-surface-variant"}`}
                                >
                                    {text}
                                </button>
                            ))}
                        </div>

                        {form.kind === "PERSONAL" && (
                            <div className="space-y-2">
                                {form.owner ? (
                                    <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3 min-h-11 text-sm">
                                        <span className="truncate">
                                            <strong>{form.owner.fullName}</strong> {form.owner.email ? <span className="text-on-surface-variant">· {form.owner.email}</span> : null}
                                        </span>
                                        <button type="button" onClick={() => set("owner", null)} className={`${btn} px-2 text-on-surface-variant`}>
                                            Zmień
                                        </button>
                                    </div>
                                ) : (
                                    <label className={label}>
                                        <span>Klient (imię, e-mail lub telefon)</span>
                                        <input value={ownerQuery} onChange={(e) => findOwners(e.target.value)} className={fieldClass()} placeholder="min. 3 znaki" />
                                        {ownerHits.length > 0 && (
                                            <ul className="rounded-xl border border-surface-container-high divide-y divide-surface-container-high">
                                                {ownerHits.map((u) => (
                                                    <li key={u.id}>
                                                        <button type="button" onClick={() => set("owner", u)} className="w-full min-h-11 px-3 text-left text-sm hover:bg-surface-container-high cursor-pointer">
                                                            {u.fullName} <span className="text-on-surface-variant">{u.email}</span>
                                                        </button>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </label>
                                )}
                            </div>
                        )}

                        <label className={label}>
                            <span>Kod (puste = losowy)</span>
                            <div className="flex gap-2">
                                <input
                                    value={form.code}
                                    onChange={(e) => set("code", e.target.value.toUpperCase())}
                                    maxLength={32}
                                    placeholder="np. LATO2027"
                                    className={fieldClass({ className: "uppercase tracking-wider" })}
                                />
                                <button type="button" onClick={() => set("code", generateDiscountCode())} aria-label="Wygeneruj losowy kod" className={`${btn} border border-surface-container-high text-on-surface shrink-0`}>
                                    <Shuffle className="w-4 h-4" aria-hidden /> Losuj
                                </button>
                            </div>
                        </label>

                        <div className="grid grid-cols-2 gap-3">
                            <label className={label}>
                                <span>Rodzaj rabatu</span>
                                <select value={form.discountType} onChange={(e) => set("discountType", e.target.value as DiscountCodeType)} className={fieldClass()}>
                                    <option value="PERCENTAGE">Procent (%)</option>
                                    <option value="FIXED_AMOUNT">Kwota (zł)</option>
                                </select>
                            </label>
                            <label className={label}>
                                <span>Wartość {form.discountType === "PERCENTAGE" ? "(%)" : "(zł)"}</span>
                                <input value={form.value} onChange={(e) => set("value", e.target.value)} inputMode="decimal" className={fieldClass({ className: "tabular-nums" })} />
                            </label>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            {form.kind === "GENERAL" ? (
                                <label className={label}>
                                    <span>Limit użyć łącznie (puste = bez limitu)</span>
                                    <input value={form.maxUses} onChange={(e) => set("maxUses", e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={fieldClass({ className: "tabular-nums" })} />
                                </label>
                            ) : (
                                <p className="text-xs text-on-surface-variant self-end pb-3">Kod dedykowany: jedno użycie.</p>
                            )}
                            <label className={label}>
                                <span>Użyć na klienta</span>
                                <input value={form.perUserLimit} onChange={(e) => set("perUserLimit", e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={fieldClass({ className: "tabular-nums" })} />
                            </label>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <label className={label}>
                                <span>Ważny od</span>
                                <input type="date" value={form.validFrom} onChange={(e) => set("validFrom", e.target.value)} className={fieldClass()} />
                            </label>
                            <label className={label}>
                                <span>Ważny do (puste = bez końca)</span>
                                <input type="date" value={form.validUntil} onChange={(e) => set("validUntil", e.target.value)} className={fieldClass()} />
                            </label>
                        </div>

                        <label className={label}>
                            <span>Opis wewnętrzny (opcjonalnie)</span>
                            <input value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={200} placeholder="np. kampania Instagram, rekompensata za spóźnienie" className={fieldClass()} />
                        </label>
                    </div>
                </Modal>
            )}

            <ConfirmDestructive
                isOpen={Boolean(toDelete)}
                onClose={() => setToDelete(null)}
                title="Usunąć kod?"
                description={`Kod ${toDelete?.code ?? ""} nie był używany – zostanie trwale usunięty.`}
                confirmLabel="Usuń kod"
                onConfirm={async () => {
                    if (!toDelete) return;
                    const res = await deleteDiscountCodeAction(toDelete.id);
                    if (res.error) return void notify.error(res.error);
                    setCodes((list) => list.filter((x) => x.id !== toDelete.id));
                    setToDelete(null);
                }}
            />
        </div>
    );
}
