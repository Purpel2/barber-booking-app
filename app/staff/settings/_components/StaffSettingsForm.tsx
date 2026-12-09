"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { notify } from "@/lib/ui/notify";
import { Switch } from "@/app/admin/_kit/ui/Switch";
import { ImageUploadField } from "@/app/admin/_kit/ImageUploadField";
import {
    PRIVACY_DEFAULT_OPTIONS,
    STAFF_NOTIFICATION_CATEGORIES,
    type StaffNotificationCategory,
    type StaffNotificationChannel,
    type StaffSettings,
} from "@/lib/staff/settings";
import { resetStationModeChoice, useStationMode } from "../../_lib/station-mode";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, SECTION_LABEL } from "../../_lib/ui";
import { saveStaffSettingsAction, uploadStaffAvatarAction } from "../actions";

/** Formularz ustawień stanowiska: powiadomienia, tryb stanowiska, maskowanie kwot i zdjęcie profilowe. */
export function StaffSettingsForm({ initial, email, avatarUrl, fullName }: { initial: StaffSettings; email: string | null; avatarUrl: string | null; fullName: string }) {
    const router = useRouter();
    const [settings, setSettings] = useState(initial);
    const [saved, setSaved] = useState(initial);
    const [avatar, setAvatar] = useState(avatarUrl);
    const [isPending, startTransition] = useTransition();
    const station = useStationMode();
    const dirty = JSON.stringify(settings) !== JSON.stringify(saved);

    const setChannel = (id: StaffNotificationCategory, channel: StaffNotificationChannel, value: boolean) =>
        setSettings((s) => ({ ...s, notifications: { ...s.notifications, [id]: { ...s.notifications[id], [channel]: value } } }));

    const save = () =>
        startTransition(async () => {
            const res = await saveStaffSettingsAction(settings);
            if (res.error || !res.settings) return void notify.error(res.error || "Nie udało się zapisać ustawień.");
            setSaved(res.settings);
            setSettings(res.settings);
            notify.success("Ustawienia zapisane.");
            router.refresh();
        });

    return (
        <div className="space-y-5">
            <section aria-labelledby="st-notif" className={`${CARD} p-4 md:p-5 space-y-4`}>
                <h2 id="st-notif" className={SECTION_LABEL}>
                    Powiadomienia
                </h2>
                {!email && <p className="text-sm text-warning-fg">Konto nie ma adresu e-mail – e-maile nie będą wysyłane.</p>}
                <ul className="divide-y divide-outline-variant/30">
                    {STAFF_NOTIFICATION_CATEGORIES.map((c) => (
                        <li key={c.id} className="py-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                            <div className="min-w-0">
                                <p className="font-semibold">{c.label}</p>
                                <p className="text-sm text-on-surface-variant">{c.description}</p>
                            </div>
                            <div className="flex flex-wrap gap-4">
                                <Switch
                                    checked={settings.notifications[c.id].inApp}
                                    onCheckedChange={(v) => setChannel(c.id, "inApp", v)}
                                    label="W aplikacji"
                                    aria-label={`${c.label}: w aplikacji`}
                                />
                                <Switch
                                    checked={settings.notifications[c.id].email}
                                    onCheckedChange={(v) => setChannel(c.id, "email", v)}
                                    label="E-mail"
                                    aria-label={`${c.label}: e-mail`}
                                    disabled={!email}
                                />
                            </div>
                        </li>
                    ))}
                </ul>
            </section>

            <section aria-labelledby="st-station" className={`${CARD} p-4 md:p-5 space-y-4`}>
                <h2 id="st-station" className={SECTION_LABEL}>
                    Tryb stanowiska
                </h2>
                <Switch
                    checked={station.enabled}
                    onCheckedChange={station.setEnabled}
                    label="Tryb stanowiska na tym urządzeniu"
                    description="Ekran nie gaśnie, po 2 min bezczynności widok wraca do dziś. Zapisywane tylko na tym urządzeniu."
                    className="w-full"
                />
                {station.isDeviceChoice && (
                    <button type="button" onClick={resetStationModeChoice} className={BTN_SECONDARY}>
                        Użyj ustawienia domyślnego konta
                    </button>
                )}
                <Switch
                    checked={settings.stationModeDefault}
                    onCheckedChange={(v) => setSettings((s) => ({ ...s, stationModeDefault: v }))}
                    label="Domyślnie włączony na nowych urządzeniach"
                    description="Np. tablet przy fotelu, na którym jeszcze nic nie wybrano."
                    className="w-full"
                />
            </section>

            <section aria-labelledby="st-privacy" className={`${CARD} p-4 md:p-5 space-y-3`}>
                <h2 id="st-privacy" className={SECTION_LABEL}>
                    Kwoty na ekranie
                </h2>
                <div role="radiogroup" aria-labelledby="st-privacy" className="grid gap-2">
                    {PRIVACY_DEFAULT_OPTIONS.map((o) => {
                        const on = settings.privacyDefault === o.id;
                        return (
                            <button
                                key={o.id}
                                type="button"
                                role="radio"
                                aria-checked={on}
                                onClick={() => setSettings((s) => ({ ...s, privacyDefault: o.id }))}
                                className={`text-left rounded-xl border p-3 min-h-14 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                    on ? "border-primary bg-primary/10" : "border-outline-variant/30 bg-surface-container-low hover:border-primary/40"
                                }`}
                            >
                                <span className="block font-semibold">{o.label}</span>
                                <span className="block text-sm text-on-surface-variant">{o.description}</span>
                            </button>
                        );
                    })}
                </div>
            </section>

            <section aria-labelledby="st-photo" className={`${CARD} p-4 md:p-5 space-y-3`}>
                <h2 id="st-photo" className={SECTION_LABEL}>
                    Zdjęcie profilowe
                </h2>
                <ImageUploadField label="Zdjęcie w panelu i na stanowisku" value={avatar} previewName={fullName} onChange={(url) => {
                    setAvatar(url);
                    router.refresh();
                }} upload={uploadStaffAvatarAction} maxDimension={512} />
                <p className="text-xs text-on-surface-variant">Zdjęcie barbera na stronie salonu zmienia administrator.</p>
            </section>

            <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-4 z-30 flex justify-end gap-2">
                {dirty && (
                    <button type="button" onClick={() => setSettings(saved)} disabled={isPending} className={BTN_SECONDARY}>
                        Cofnij zmiany
                    </button>
                )}
                <button type="button" onClick={save} disabled={!dirty || isPending} className={BTN_PRIMARY}>
                    {isPending ? "Zapisywanie…" : "Zapisz ustawienia"}
                </button>
            </div>
        </div>
    );
}
