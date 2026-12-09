"use client";

import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { useState, useTransition } from "react";
import { Percent, Plus, Scissors, Trash2, UserRound, X } from "lucide-react";
import { Modal } from "@/app/admin/_kit/ui";
import { ImageUploadField } from "@/app/admin/_kit/ImageUploadField";
import { notify } from "@/lib/ui/notify";
import {
    createBarber,
    setBarberServicesAction,
    updateBarberProfileAction,
    uploadBarberImageAction,
    type AccountSearchItem,
    type StaffMemberDetail,
    type StaffServiceOption,
} from "../actions";
import { AccountPicker } from "./AccountPicker";
import { updateBarberCommissionRate } from "@/app/admin/reports/actions";
import { BARBER_FULL_BIO_MAX, BARBER_QUOTE_MAX, BARBER_SPECIALTIES_MAX, BARBER_SPECIALTY_MAX_LENGTH, normalizeSpecialties } from "@/lib/barbers/page-text-rules";

type ProfileTab = "details" | "page";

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
 * Profil pracownika w dwóch zakładkach: „Dane” (zdjęcie, dane, krótkie bio, prowizja, usługi) i „Strona Barberzy” (cytat, pełna biografia, specjalizacje).
 */
export function BarberProfileModal({ member, services, onClose, onSaved }: BarberProfileModalProps) {
    const isEdit = Boolean(member);
    const [name, setName] = useState(member?.name ?? "");
    const [slug, setSlug] = useState(member?.slug ?? "");
    const [role, setRole] = useState(member?.role ?? "Barber");
    const [tab, setTab] = useState<ProfileTab>("details");
    const [bio, setBio] = useState(member?.bio ?? "");
    const [quote, setQuote] = useState(member?.profile.quote ?? "");
    const [fullBio, setFullBio] = useState(member?.profile.fullBio ?? "");
    const [specialties, setSpecialties] = useState<string[]>(member?.profile.specialties ?? []);
    const [specialtyDraft, setSpecialtyDraft] = useState("");
    const [imageUrl, setImageUrl] = useState<string | null>(member?.imageUrl ?? null);
    const [lunchStart, setLunchStart] = useState("12:00");
    const [lunchEnd, setLunchEnd] = useState("12:30");
    const [servicePercent, setServicePercent] = useState(String(member?.commission.servicePercent ?? 40));
    const [serviceIds, setServiceIds] = useState<string[]>(member?.serviceIds ?? services.filter((s) => s.performedByAll).map((s) => s.id));
    const [account, setAccount] = useState<AccountSearchItem | null>(null);
    const [isPending, startTransition] = useTransition();

    const handleSave = () => {
        if (!member && !account) {
            notify.error("Wybierz konto pracownika albo wyślij zaproszenie.");
            return;
        }
        if (!name.trim()) {
            notify.error("Podaj imię i nazwisko.");
            return;
        }
        const sp = Number(servicePercent.replace(",", "."));
        if (!(sp >= 0 && sp <= 100)) {
            notify.error("Prowizja musi mieścić się w zakresie 0–100%.");
            return;
        }

        const finalSpecialties = specialtyDraft.trim() ? normalizeSpecialties([...specialties, specialtyDraft]) : specialties;

        startTransition(async () => {
            let barberId = member?.barberId ?? null;
            if (member) {
                const res = await updateBarberProfileAction({ barberId: member.barberId, slug, name, role, bio, imageUrl, quote, fullBio, specialties: finalSpecialties });
                if (res.error) return void notify.error(res.error);
            } else {
                const res = await createBarber({
                    userId: account?.id ?? "",
                    name,
                    role,
                    bio,
                    imageUrl: imageUrl ?? undefined,
                    quote,
                    fullBio,
                    specialties: finalSpecialties,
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

    const addSpecialty = () => {
        const next = normalizeSpecialties([...specialties, specialtyDraft]);
        if (next.length > BARBER_SPECIALTIES_MAX) {
            notify.error(`Można dodać najwyżej ${BARBER_SPECIALTIES_MAX} specjalizacji.`);
            return;
        }
        setSpecialties(next);
        setSpecialtyDraft("");
    };

    const tabClass = (active: boolean) =>
        `min-h-11 px-4 rounded-xl text-xs font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            active ? "bg-primary text-on-primary" : "bg-surface-input border border-surface-container-high text-on-surface-variant hover:text-on-surface"
        }`;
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
                        className="inline-flex min-h-11 px-5 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors items-center justify-center"
                    >
                        {isPending ? "Zapisywanie…" : isEdit ? "Zapisz profil" : "Dodaj pracownika"}
                    </button>
                </div>
            }
        >
            <div role="tablist" aria-label="Sekcje profilu" className="flex flex-wrap gap-2 mb-5">
                <button type="button" role="tab" id="profile-tab-details" aria-controls="profile-panel-details" aria-selected={tab === "details"} onClick={() => setTab("details")} className={tabClass(tab === "details")}>
                    Dane
                </button>
                <button type="button" role="tab" id="profile-tab-page" aria-controls="profile-panel-page" aria-selected={tab === "page"} onClick={() => setTab("page")} className={tabClass(tab === "page")}>
                    Strona Barberzy
                </button>
            </div>

            <div role="tabpanel" id="profile-panel-page" aria-labelledby="profile-tab-page" hidden={tab !== "page"} className="space-y-5">
                <p className="text-xs text-on-surface-variant">
                    Treści sekcji barbera na stronie /barbers. Puste pola się nie wyświetlają, a bez pełnej biografii strona pokazuje krótkie bio z zakładki „Dane”.
                </p>
                <label className="block text-xs font-bold text-on-surface">
                    Cytat
                    <input value={quote} onChange={(e) => setQuote(e.target.value)} maxLength={BARBER_QUOTE_MAX} placeholder="Np. Dobre cięcie zaczyna się od rozmowy." className={`${field} mt-1`} />
                    <span className="block mt-1 font-normal text-on-surface-variant tabular-nums">{quote.length}/{BARBER_QUOTE_MAX}</span>
                </label>
                <label className="block text-xs font-bold text-on-surface">
                    Pełna biografia
                    <textarea rows={10} value={fullBio} onChange={(e) => setFullBio(e.target.value)} maxLength={BARBER_FULL_BIO_MAX} className="w-full mt-1 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl p-3 outline-none focus-visible:ring-2 focus-visible:ring-primary" />
                    <span className="block mt-1 font-normal text-on-surface-variant">Nowa linia zaczyna nowy akapit. <span className="tabular-nums">{fullBio.length}/{BARBER_FULL_BIO_MAX}</span></span>
                </label>
                <fieldset className="space-y-2">
                    <legend className="text-xs font-bold text-on-surface">
                        Główne specjalizacje <span className="font-normal text-on-surface-variant tabular-nums">({specialties.length}/{BARBER_SPECIALTIES_MAX})</span>
                    </legend>
                    {specialties.length > 0 && (
                        <ul className="flex flex-wrap gap-2">
                            {specialties.map((s) => (
                                <li key={s} className="inline-flex items-center gap-1 pl-3 rounded-xl border border-primary/40 bg-primary/10 text-xs text-on-surface">
                                    {s}
                                    <button
                                        type="button"
                                        onClick={() => setSpecialties((prev) => prev.filter((x) => x !== s))}
                                        aria-label={`Usuń specjalizację: ${s}`}
                                        className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-danger-fg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                        <X className="w-3.5 h-3.5" aria-hidden />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    <div className="flex gap-2">
                        <input
                            value={specialtyDraft}
                            onChange={(e) => setSpecialtyDraft(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    e.preventDefault();
                                    if (specialtyDraft.trim()) addSpecialty();
                                }
                            }}
                            maxLength={BARBER_SPECIALTY_MAX_LENGTH}
                            placeholder="Np. Skin Fade"
                            aria-label="Nowa specjalizacja"
                            disabled={specialties.length >= BARBER_SPECIALTIES_MAX}
                            className={`${field} flex-1 disabled:opacity-50`}
                        />
                        <button
                            type="button"
                            onClick={addSpecialty}
                            disabled={!specialtyDraft.trim() || specialties.length >= BARBER_SPECIALTIES_MAX}
                            className="min-h-11 inline-flex items-center gap-1.5 px-4 rounded-xl text-xs font-bold bg-surface-input border border-surface-container-high text-on-surface hover:border-primary cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <Plus className="w-3.5 h-3.5" aria-hidden />
                            Dodaj
                        </button>
                    </div>
                    <p className="text-xs text-on-surface-variant">Enter dodaje specjalizację. Kolejność na stronie jest taka jak tutaj.</p>
                </fieldset>
            </div>

            <div role="tabpanel" id="profile-panel-details" aria-labelledby="profile-tab-details" hidden={tab !== "details"} className="space-y-5">
                {!isEdit && (
                    <div className="space-y-1">
                        <AccountPicker
                            label="Konto pracownika"
                            value={account}
                            onChange={(a) => {
                                setAccount(a);
                                if (a && !name.trim()) setName(a.fullName);
                            }}
                        />
                        <p className="text-xs text-on-surface-variant">
                            Pracownik loguje się na to konto. Nie ma jeszcze konta? Użyj „Zaproś pracownika”, a profil powstanie po rejestracji z linku.
                        </p>
                    </div>
                )}
                <div className="space-y-2">
                    <ImageUploadField label="Zdjęcie" value={imageUrl} previewName={name} onChange={setImageUrl} upload={uploadBarberImageAction} />
                    <p className="text-xs text-on-surface-variant">
                        Zalecane zdjęcie pionowe 4:5, min. 800 × 1000 px, twarz w górnej części kadru. JPG, PNG lub WebP.
                    </p>
                    {imageUrl ? (
                        <button type="button" onClick={() => setImageUrl(null)} className="min-h-11 inline-flex items-center gap-1.5 px-3 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-danger-fg bg-surface-input border border-surface-container-high cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                            <Trash2 className="w-3.5 h-3.5" aria-hidden />
                            Usuń zdjęcie
                        </button>
                    ) : (
                        <p className="text-xs text-on-surface-variant">Bez zdjęcia strona pokazuje pierwszą literę imienia.</p>
                    )}
                </div>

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
                    Krótkie bio (karta na stronie głównej)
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
