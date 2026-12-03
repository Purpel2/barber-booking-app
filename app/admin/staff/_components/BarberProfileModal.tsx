"use client";

import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { useState, useTransition } from "react";
import { Percent, Scissors, UserRound } from "lucide-react";
import { Modal } from "@/app/admin/_kit/ui";
import { ImageUploadField } from "@/app/admin/_kit/ImageUploadField";
import { notify } from "@/lib/ui/notify";
import {
    createBarber,
    setBarberServicesAction,
    updateBarberProfileAction,
    uploadBarberImageAction,
    type StaffMemberDetail,
    type StaffServiceOption,
} from "../actions";
import { updateBarberCommissionRate } from "@/app/admin/reports/actions";

interface BarberProfileModalProps {
    member: StaffMemberDetail | null;
    services: StaffServiceOption[];
    onClose: () => void;
    onSaved: () => void;
}

const toMinute = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
};

/**
 * Profil pracownika w jednym miejscu: zdjęcie (upload do Storage), dane, prowizja i wykonywane usługi.
 */
export function BarberProfileModal({ member, services, onClose, onSaved }: BarberProfileModalProps) {
    const isEdit = Boolean(member);
    const [name, setName] = useState(member?.name ?? "");
    const [slug, setSlug] = useState(member?.slug ?? "");
    const [role, setRole] = useState(member?.role ?? "Barber");
    const [bio, setBio] = useState(member?.bio ?? "");
    const [imageUrl, setImageUrl] = useState<string | null>(member?.imageUrl ?? null);
    const [lunchStart, setLunchStart] = useState("12:00");
    const [lunchEnd, setLunchEnd] = useState("12:30");
    const [servicePercent, setServicePercent] = useState(String(member?.commission.servicePercent ?? 40));
    const [serviceIds, setServiceIds] = useState<string[]>(member?.serviceIds ?? services.filter((s) => s.performedByAll).map((s) => s.id));
    const [isPending, startTransition] = useTransition();

    const handleSave = () => {
        if (!name.trim()) {
            notify.error("Podaj imię i nazwisko.");
            return;
        }
        const sp = Number(servicePercent.replace(",", "."));
        if (!(sp >= 0 && sp <= 100)) {
            notify.error("Prowizja musi mieścić się w zakresie 0–100%.");
            return;
        }

        startTransition(async () => {
            let barberId = member?.barberId ?? null;
            if (member) {
                const res = await updateBarberProfileAction({ barberId: member.barberId, slug, name, role, bio, imageUrl });
                if (res.error) return void notify.error(res.error);
            } else {
                const res = await createBarber({
                    name,
                    role,
                    bio,
                    imageUrl: imageUrl ?? undefined,
                    breakStartMinute: toMinute(lunchStart),
                    breakEndMinute: toMinute(lunchEnd),
                });
                if (res.error || !res.barberId) return void notify.error(res.error ?? "Nie udało się utworzyć profilu.");
                barberId = res.barberId;
            }

            const commissionChanged =
                !member || sp !== member.commission.servicePercent;
            if (barberId && commissionChanged) {
                const res = await updateBarberCommissionRate({
                    barberId,
                    serviceCommissionPercent: sp,
                    notes: "Zmiana z profilu pracownika",
                });
                if (res.error) return void notify.error(res.error);
            }

            const servicesChanged = !member || [...serviceIds].sort().join() !== [...member.serviceIds].sort().join();
            if (barberId && servicesChanged) {
                const res = await setBarberServicesAction(barberId, serviceIds);
                if (res.error) return void notify.error(res.error);
            }

            notify.success(member ? "Profil zapisany." : `Dodano: ${name}.`);
            onSaved();
            onClose();
        });
    };

    const field = "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary";
    const primaryServices = services.filter((s) => !s.isAddon);
    const addonServices = services.filter((s) => s.isAddon);

    const renderServiceChip = (s: StaffServiceOption) => {
        const checked = serviceIds.includes(s.id);
        return (
            <label
                key={s.id}
                className={`min-h-11 inline-flex items-center gap-2 px-3 rounded-xl border text-xs cursor-pointer ${
                    checked ? "border-primary bg-primary/10 text-on-surface" : "border-surface-container-high bg-surface-input text-on-surface-variant"
                } ${s.isActive ? "" : "opacity-60"}`}
            >
                <Checkbox bare
                    checked={checked}
                    onChange={(e) => setServiceIds((prev) => (e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id)))}
                />
                {s.name}
                {!s.isActive && <span className="text-on-surface-variant">(ukryta)</span>}
            </label>
        );
    };

    return (
        <Modal guardUnsavedChanges
            isOpen
            onClose={onClose}
            title={isEdit ? `Profil: ${member!.name}` : "Nowy pracownik"}
            icon={<UserRound className="w-5 h-5 text-primary" />}
            size="lg"
            footer={
                <div className="flex items-center justify-end gap-2 w-full">
                    <button type="button" onClick={onClose} className="min-h-11 px-4 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface bg-surface-input border border-surface-container-high cursor-pointer">
                        Anuluj
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={isPending}
                        className="min-h-11 px-5 rounded-xl text-xs font-bold bg-primary text-on-primary hover:bg-primary-hover cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        {isPending ? "Zapisywanie…" : isEdit ? "Zapisz profil" : "Dodaj pracownika"}
                    </button>
                </div>
            }
        >
            <div className="space-y-5">
                <ImageUploadField label="Zdjęcie" value={imageUrl} previewName={name} onChange={setImageUrl} upload={uploadBarberImageAction} />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="text-xs font-bold text-on-surface">
                        Imię i nazwisko *
                        <input value={name} onChange={(e) => setName(e.target.value)} className={`${field} mt-1`} />
                    </label>
                    <label className="text-xs font-bold text-on-surface">
                        Stanowisko
                        <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Barber, Master Barber…" className={`${field} mt-1`} />
                    </label>
                </div>
                {isEdit && (
                    <label className="block text-xs font-bold text-on-surface">
                        Adres w linkach strony
                        <span className="mt-1 flex items-center rounded-xl bg-surface-input border border-surface-container-high focus-within:border-primary">
                            <span className="pl-3 text-xs text-on-surface-variant whitespace-nowrap">/portfolio?barber=</span>
                            <input
                                value={slug}
                                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/\s+/g, "-"))}
                                maxLength={60}
                                className="min-w-0 flex-1 min-h-11 bg-transparent text-on-surface text-xs px-1 pr-3 outline-none"
                                aria-describedby="slug-hint"
                            />
                        </span>
                        <span id="slug-hint" className="block mt-1 font-normal text-on-surface-variant">
                            Małe litery, cyfry i myślniki. Zmiana unieważnia wcześniej udostępnione linki z poprzednim adresem.
                        </span>
                    </label>
                )}
                <label className="block text-xs font-bold text-on-surface">
                    Bio (strona zespołu)
                    <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full mt-1 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl p-3 outline-none" />
                </label>

                {!isEdit && (
                    <div className="grid grid-cols-2 gap-3">
                        <label className="text-xs font-bold text-on-surface">
                            Przerwa obiadowa od
                            <input type="time" value={lunchStart} onChange={(e) => setLunchStart(e.target.value)} className={`${field} mt-1 tabular-nums`} />
                        </label>
                        <label className="text-xs font-bold text-on-surface">
                            do
                            <input type="time" value={lunchEnd} onChange={(e) => setLunchEnd(e.target.value)} className={`${field} mt-1 tabular-nums`} />
                        </label>
                    </div>
                )}

                <fieldset className="rounded-2xl border border-surface-container-high p-3 space-y-2">
                    <legend className="px-1 text-xs font-bold text-on-surface flex items-center gap-1.5">
                        <Percent className="w-3.5 h-3.5 text-primary" aria-hidden />
                        Prowizja
                    </legend>
                    <label className="block text-xs font-bold text-on-surface">
                        Od usług (%)
                        <input inputMode="decimal" value={servicePercent} onChange={(e) => setServicePercent(e.target.value)} className={`${field} mt-1 tabular-nums`} />
                    </label>
                    <p className="text-xs text-on-surface-variant">
                        {member?.commission.isDefault ? "Obecnie stawki domyślne. " : ""}
                        Nowa stawka obowiązuje od teraz. Wcześniejsze rozliczenia zostają bez zmian.
                    </p>
                </fieldset>

                <fieldset className="space-y-2">
                    <legend className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                        <Scissors className="w-3.5 h-3.5 text-primary" aria-hidden />
                        Wykonywane usługi ({serviceIds.length})
                    </legend>
                    <div className="flex flex-wrap gap-2">{primaryServices.map(renderServiceChip)}</div>
                    {addonServices.length > 0 && (
                        <>
                            <p className="text-xs text-on-surface-variant pt-1">Dodatki</p>
                            <div className="flex flex-wrap gap-2">{addonServices.map(renderServiceChip)}</div>
                        </>
                    )}
                    <p className="text-xs text-on-surface-variant">
                        Indywidualne ceny i czasy ustawisz w cenniku zespołu (Usługi).
                    </p>
                </fieldset>
            </div>
        </Modal>
    );
}
