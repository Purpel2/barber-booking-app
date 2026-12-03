"use client";

import { useEffect, useState, useTransition } from "react";
import { Mail, TicketPercent } from "lucide-react";
import { Modal, StatusBadge } from "@/app/admin/_kit/ui";
import { notify } from "@/lib/ui/notify";
import { fieldClass } from "@/lib/ui/field-styles";
import { DISCOUNT_STATUS_LABEL, describeDiscount, discountCodeStatus, type DiscountCodeType } from "@/lib/discount-codes/core";
import { createPersonalCodeForClientAction, getDiscountCodesAction, sendDiscountCodeEmailAction, type AdminDiscountCode } from "@/app/admin/discount-codes/actions";
import { CopyCodeButton } from "@/app/admin/discount-codes/_components/CopyCodeButton";

const PRESETS: { id: string; label: string; type: DiscountCodeType; value: number; days: number; description: string }[] = [
    { id: "anniversary", label: "Rocznica konta", type: "PERCENTAGE", value: 15, days: 30, description: "Rocznica konta" },
    { id: "compensation", label: "Rekompensata", type: "FIXED_AMOUNT", value: 20, days: 60, description: "Rekompensata" },
    { id: "free", label: "Wizyta gratis", type: "PERCENTAGE", value: 100, days: 60, description: "Wizyta gratis (rekompensata)" },
];

const btn = "min-h-11 px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

/** szybki kod dedykowany z karty klienta (jednorazowy, ważny N dni). */
export function PersonalCodeModal({ userId, clientName, clientEmail, onClose }: { userId: string; clientName: string; clientEmail: string | null; onClose: () => void }) {
    const [type, setType] = useState<DiscountCodeType>("PERCENTAGE");
    const [value, setValue] = useState("15");
    const [days, setDays] = useState("30");
    const [description, setDescription] = useState("Rocznica konta");
    const [created, setCreated] = useState<AdminDiscountCode | null>(null);
    const [existing, setExisting] = useState<AdminDiscountCode[] | null>(null);
    const [isPending, startTransition] = useTransition();
    const [sentTo, setSentTo] = useState<string | null>(null);

    const sendEmail = () =>
        startTransition(async () => {
            if (!created) return;
            const res = await sendDiscountCodeEmailAction(created.id);
            if (res.error) return void notify.error(res.error);
            setSentTo(res.sentTo ?? clientEmail);
            notify.success(`Kod wysłany na ${res.sentTo ?? clientEmail ?? "e-mail klienta"}.`);
        });

    useEffect(() => {
        let alive = true;
        getDiscountCodesAction({ userId })
            .then((list) => alive && setExisting(list))
            .catch(() => alive && setExisting([]));
        return () => {
            alive = false;
        };
    }, [userId]);

    const applyPreset = (p: (typeof PRESETS)[number]) => {
        setType(p.type);
        setValue(String(p.value));
        setDays(String(p.days));
        setDescription(p.description);
    };

    const generate = () =>
        startTransition(async () => {
            const res = await createPersonalCodeForClientAction({
                userId,
                discountType: type,
                value: Number(value.replace(",", ".")),
                validDays: Number(days || "30"),
                description,
            });
            if (res.error || !res.data) return void notify.error(res.error ?? "Nie udało się wygenerować kodu.");
            setCreated(res.data);
            setExisting((list) => [res.data!, ...(list ?? [])]);
        });

    return (
        <Modal
            isOpen
            onClose={() => !isPending && onClose()}
            title="Kod rabatowy dla klienta"
            subtitle={clientName}
            icon={<TicketPercent className="w-5 h-5 text-primary" />}
            size="md"
            footer={
                <div className="flex justify-end gap-2 w-full">
                    <button type="button" onClick={onClose} disabled={isPending} className={`${btn} border border-surface-container-high text-on-surface`}>
                        Zamknij
                    </button>
                    {created && clientEmail && (
                        <button type="button" onClick={sendEmail} disabled={isPending || Boolean(sentTo)} className={`${btn} bg-primary text-on-primary`} data-testid="personal-code-send">
                            <Mail className="w-4 h-4" aria-hidden />
                            {sentTo ? "Wysłano" : isPending ? "Wysyłanie…" : "Wyślij kod e-mailem do klienta"}
                        </button>
                    )}
                    {!created && (
                        <button type="button" onClick={generate} disabled={isPending} className={`${btn} bg-primary text-on-primary`} data-testid="personal-code-generate">
                            {isPending ? "Generowanie…" : "Wygeneruj kod"}
                        </button>
                    )}
                </div>
            }
        >
            {created ? (
                <div className="space-y-3" role="status">
                    <p className="text-xs text-on-surface-variant">
                        Kod jednorazowy, tylko dla tego klienta.{" "}
                        {sentTo ? `Wysłano na ${sentTo} (także w powiadomieniach w aplikacji).` : clientEmail ? `Wyślij go e-mailem na ${clientEmail} albo przekaż telefonicznie.` : "Przekaż go telefonicznie."}
                    </p>
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-primary/40 bg-primary/10 p-4">
                        <span className="text-xl font-bold tracking-wider text-on-surface break-all" data-testid="personal-code-value">
                            {created.code}
                        </span>
                        <CopyCodeButton code={created.code} label />
                    </div>
                    <p className="text-xs text-on-surface-variant">
                        {describeDiscount(created.discountType, created.value)} · ważny do{" "}
                        {created.validUntil ? new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw" }).format(new Date(created.validUntil)) : "odwołania"}
                    </p>
                </div>
            ) : (
                <div className="space-y-4">
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Szablony kodu">
                        {PRESETS.map((p) => (
                            <button key={p.id} type="button" onClick={() => applyPreset(p)} className={`${btn} border border-surface-container-high text-on-surface`}>
                                {p.label} ({describeDiscount(p.type, p.value)})
                            </button>
                        ))}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <label className="text-xs font-bold text-on-surface space-y-1 block">
                            <span>Rodzaj rabatu</span>
                            <select value={type} onChange={(e) => setType(e.target.value as DiscountCodeType)} className={fieldClass()}>
                                <option value="PERCENTAGE">Procent (%)</option>
                                <option value="FIXED_AMOUNT">Kwota (zł)</option>
                            </select>
                        </label>
                        <label className="text-xs font-bold text-on-surface space-y-1 block">
                            <span>Wartość</span>
                            <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" className={fieldClass({ className: "tabular-nums" })} />
                        </label>
                        <label className="text-xs font-bold text-on-surface space-y-1 block">
                            <span>Ważny (dni)</span>
                            <input value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={fieldClass({ className: "tabular-nums" })} />
                        </label>
                        <label className="text-xs font-bold text-on-surface space-y-1 block">
                            <span>Powód (wewnętrzny)</span>
                            <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} className={fieldClass()} />
                        </label>
                    </div>
                </div>
            )}

            {existing && existing.length > 0 && (
                <section className="mt-5 space-y-2" aria-label="Kody klienta">
                    <h3 className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Kody klienta</h3>
                    <ul className="space-y-1.5">
                        {existing.slice(0, 5).map((c) => {
                            const status = discountCodeStatus(c);
                            return (
                                <li key={c.id} className="flex items-center justify-between gap-2 text-xs rounded-xl border border-surface-container-high px-3 min-h-11">
                                    <span className="min-w-0 truncate">
                                        <strong className="tracking-wider">{c.code}</strong> · {describeDiscount(c.discountType, c.value)}
                                    </span>
                                    <StatusBadge tone={status === "ACTIVE" ? "success" : "muted"}>{DISCOUNT_STATUS_LABEL[status]}</StatusBadge>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            )}
        </Modal>
    );
}
