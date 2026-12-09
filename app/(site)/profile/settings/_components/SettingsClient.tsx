"use client";

import { useState, useTransition, useRef } from "react";
import { motion } from "motion/react";
import {
    User,
    Mail,
    Phone,
    Lock,
    Bell,
    KeyRound,
    Upload,
    Check,
    Trash2,
    Loader2,
    X,
} from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { Avatar } from "@/lib/ui/Avatar";
import { compressToWebp } from "@/lib/ui/compress-image";
import FavoriteBarberCard from "@/app/(site)/profile/_components/FavoriteBarberCard";
import { MarketingConsentPanel } from "@/app/(site)/profile/_components/MarketingConsentPanel";
import {
    updateUserProfile,
    changeUserPassword,
    updateUserEmail,
    uploadMyAvatarAction,
    removeMyAvatarAction,
    deleteUserAccountAction,
} from "../../actions";
import { btnDanger } from "@/lib/ui/buttons";

interface BarberOption {
    id: string;
    name: string;
    role: string | null;
    imageUrl: string | null;
}

const AVATAR_MAX_DIMENSION = 512;

const PHONE_PREFIXES = [
    { value: "+48", label: "+48 (PL)" },
    { value: "+44", label: "+44 (UK)" },
    { value: "+49", label: "+49 (DE)" },
    { value: "+420", label: "+420 (CZ)" },
    { value: "+380", label: "+380 (UA)" },
    { value: "+1", label: "+1 (US)" },
    { value: "+33", label: "+33 (FR)" },
    { value: "+34", label: "+34 (ES)" },
    { value: "+39", label: "+39 (IT)" },
    { value: "+31", label: "+31 (NL)" },
    { value: "+47", label: "+47 (NO)" },
    { value: "+43", label: "+43 (AT)" },
];

interface SettingsClientProps {
    user: {
        id: string;
        firstName?: string | null;
        lastName?: string | null;
        fullName?: string | null;
        email: string;
        avatarUrl?: string | null;
        phonePrefix?: string | null;
        phoneBody?: string | null;
        createdAt: Date;
        favoriteBarberId?: string | null;
        favoriteBarber?: {
            id: string;
            name: string;
            role: string | null;
            imageUrl: string | null;
        } | null;
    };
    barbers: BarberOption[];
    isVip: boolean;
    notice?: "phone" | "email" | null;
}

/**
 * Ustawienia konta klienta: dane osobowe, logowanie, powiadomienia (zgody zapisywane w bazie) i zdjęcie profilowe.
 * @param user - Dane użytkownika.
 * @param barbers - Opcje wyboru ulubionego barbera.
 * @param isVip - Czy klient ma aktywne członkostwo VIP.
 * @returns Widok ustawień konta.
 */
export default function SettingsClient({ user, barbers, isVip, notice = null }: SettingsClientProps) {
    const [isPending, startTransition] = useTransition();

    const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl || null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const handleAvatarFile = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith("image/")) {
            notify.error("Wybierz poprawny plik graficzny (JPG, PNG, WebP).");
            return;
        }

        if (file.size > 5 * 1024 * 1024) {
            notify.error("Rozmiar zdjęcia nie może przekraczać 5 MB.");
            return;
        }

        const previewUrl = URL.createObjectURL(file);
        const previousAvatarUrl = avatarUrl;
        setAvatarUrl(previewUrl);

        startTransition(async () => {
            const formData = new FormData();
            try {
                const blob = await compressToWebp(file, AVATAR_MAX_DIMENSION);
                formData.append("avatarFile", blob, `${file.name.replace(/\.[^/.]+$/, "") || "avatar"}.webp`);
            } catch {
                formData.append("avatarFile", file);
            }
            const res = await uploadMyAvatarAction(formData);
            URL.revokeObjectURL(previewUrl);
            if (res.success && res.avatarUrl) {
                setAvatarUrl(res.avatarUrl);
                notify.success(res.message || "Zdjęcie profilowe zostało zaktualizowane.");
            } else {
                setAvatarUrl(previousAvatarUrl);
                notify.error(res.message || "Nie udało się zapisać zdjęcia profilowego.");
            }
        });
    };

    const handleRemoveAvatar = () => {
        const previousAvatarUrl = avatarUrl;
        setAvatarUrl(null);
        startTransition(async () => {
            const res = await removeMyAvatarAction();
            if (res.success) {
                notify.success(res.message || "Usunięto zdjęcie profilowe.");
            } else {
                setAvatarUrl(previousAvatarUrl);
                notify.error(res.message || "Nie udało się usunąć zdjęcia profilowego.");
            }
        });
    };

    const [deleteEvadeStep, setDeleteEvadeStep] = useState(0);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [isDeletingAccount, setIsDeletingAccount] = useState(false);
    const lastEvadeTimeRef = useRef(0);

    const triggerEvadeStep = () => {
        const now = Date.now();
        if (now - lastEvadeTimeRef.current < 450) return;
        lastEvadeTimeRef.current = now;

        setDeleteEvadeStep((prev) => {
            if (prev < 4) return prev + 1;
            return prev;
        });
    };

    const handleConfirmDeleteAccount = async () => {
        setIsDeletingAccount(true);
        try {
            const res = await deleteUserAccountAction();
            if (res.success) {
                notify.success(res.message);
                window.location.href = "/";
            } else {
                notify.error(res.message);
                setIsDeletingAccount(false);
            }
        } catch {
            notify.error("Wystąpił nieoczekiwany błąd podczas usuwania konta.");
            setIsDeletingAccount(false);
        }
    };

    const [firstName, setFirstName] = useState(user.firstName || "");
    const [lastName, setLastName] = useState(user.lastName || "");
    const [phonePrefix, setPhonePrefix] = useState(user.phonePrefix || "+48");
    const [phoneBody, setPhoneBody] = useState(user.phoneBody || "");

    const handleSaveProfile = (e: React.FormEvent) => {
        e.preventDefault();
        startTransition(async () => {
            const res = await updateUserProfile({ firstName, lastName, phonePrefix, phoneBody });
            if (res.success) {
                notify.success(res.message);
            } else {
                notify.error(res.message || "Błąd podczas zapisu.");
            }
        });
    };

    const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
    const [newEmail, setNewEmail] = useState("");

    const handleSaveEmail = (e: React.FormEvent) => {
        e.preventDefault();
        startTransition(async () => {
            const res = await updateUserEmail(newEmail);
            if (res.success) {
                setIsEmailModalOpen(false);
                setNewEmail("");
                notify.success(res.message);
            } else {
                notify.error(res.message || "Błąd podczas zmiany e-maila.");
            }
        });
    };

    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");

    const handleChangePassword = (e: React.FormEvent) => {
        e.preventDefault();
        if (!currentPassword) {
            notify.error("Podaj obecne hasło.");
            return;
        }
        if (newPassword.length < 8) {
            notify.error("Hasło musi mieć co najmniej 8 znaków.");
            return;
        }
        if (newPassword !== confirmPassword) {
            notify.error("Wprowadzone hasła nie są identyczne.");
            return;
        }

        startTransition(async () => {
            const res = await changeUserPassword(currentPassword, newPassword);
            if (res.success) {
                setCurrentPassword("");
                setNewPassword("");
                setConfirmPassword("");
                notify.success(res.message);
            } else {
                notify.error(res.message || "Błąd podczas zmiany hasła.");
            }
        });
    };

    return (
        <div className="w-full space-y-8">
            <section className="pb-6 border-b border-surface-container-high/80">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-on-surface">
                            Ustawienia konta
                        </h1>
                        <p className="text-xs text-on-surface-variant mt-1">
                            Dane kontaktowe, hasło i powiadomienia.
                        </p>
                    </div>

                </div>
                {notice === "phone" && (
                    <div role="alert" className="p-4 rounded-2xl bg-warning-bg border border-warning-border text-sm text-warning-fg">
                        Uzupełnij numer telefonu w sekcji „Dane osobowe” – bez niego nie zarezerwujesz wizyty online.
                    </div>
                )}
                {notice === "email" && (
                    <div role="status" className="p-4 rounded-2xl bg-success-bg border border-success-border text-sm text-success-fg">
                        Nowy adres e-mail został potwierdzony.
                    </div>
                )}
            </section>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
                <div className="xl:col-span-6 space-y-6">
                    <section className="bg-surface-container border border-surface-container-high rounded-2xl p-6 sm:p-7 shadow-xl space-y-6">
                        <div className="flex items-center justify-between pb-4 border-b border-surface-container-high/60">
                            <div>
                                <span className="text-xs font-bold uppercase tracking-label text-primary block mb-1">
                                    Profil
                                </span>
                                <h2 className="font-headline font-bold text-lg text-on-surface">
                                    Dane osobowe
                                </h2>
                            </div>
                            <User className="w-5 h-5 text-on-surface-variant/40" />
                        </div>

                        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 rounded-xl bg-surface-container/40 border border-surface-container-high/60">
                            <Avatar seed={user.id}
                                src={avatarUrl}
                                name={user.fullName || `${user.firstName} ${user.lastName}`}
                                size="xl"
                                shape="rounded"
                            />

                            <div className="flex-1 min-w-0 space-y-1">
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-bold text-on-surface truncate">
                                        {user.fullName || "Twoje konto"}
                                    </span>
                                    {isVip && (
                                        <span className="text-xs font-bold uppercase tracking-wider text-primary bg-primary/10 border border-primary/25 px-2 py-0.5 rounded-md">
                                            VIP
                                        </span>
                                    )}
                                </div>
                                <div className="text-xs text-on-surface-variant">
                                    <span>{user.email}</span>
                                </div>

                                <div className="flex items-center gap-3 pt-2">
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/*"
                                        onChange={handleAvatarFile}
                                        className="hidden"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => fileInputRef.current?.click()}
                                        className="text-xs font-semibold text-primary hover:underline flex items-center gap-1.5 transition-colors cursor-pointer"
                                    >
                                        <Upload className="w-3.5 h-3.5" />
                                        <span>Zmień zdjęcie</span>
                                    </button>

                                    {avatarUrl && (
                                        <button
                                            type="button"
                                            onClick={handleRemoveAvatar}
                                            className="text-xs font-semibold text-on-surface-variant hover:text-danger-fg flex items-center gap-1 transition-colors cursor-pointer"
                                        >
                                            <Trash2 className="w-3 h-3" />
                                            <span>Usuń</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        <form onSubmit={handleSaveProfile} className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label htmlFor="settings-first-name" className="block text-xs uppercase font-bold tracking-wider text-on-surface-variant">
                                        Imię
                                    </label>
                                    <input
                                        id="settings-first-name"
                                        type="text"
                                        required
                                        value={firstName}
                                        onChange={(e) => setFirstName(e.target.value)}
                                        className="w-full bg-surface-input border border-surface-container-high rounded-xl px-3.5 py-2.5 text-xs text-on-surface focus:outline-none focus:border-primary transition-colors"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label htmlFor="settings-last-name" className="block text-xs uppercase font-bold tracking-wider text-on-surface-variant">
                                        Nazwisko
                                    </label>
                                    <input
                                        id="settings-last-name"
                                        type="text"
                                        required
                                        value={lastName}
                                        onChange={(e) => setLastName(e.target.value)}
                                        className="w-full bg-surface-input border border-surface-container-high rounded-xl px-3.5 py-2.5 text-xs text-on-surface focus:outline-none focus:border-primary transition-colors"
                                    />
                                </div>

                                <div className="sm:col-span-2 space-y-1.5">
                                    <label htmlFor="settings-phone" className="block text-xs uppercase font-bold tracking-wider text-on-surface-variant">
                                        Numer telefonu
                                    </label>
                                    <div className="flex gap-2.5">
                                        <select
                                            aria-label="Numer kierunkowy"
                                            value={phonePrefix}
                                            onChange={(e) => setPhonePrefix(e.target.value)}
                                            className="bg-surface-input border border-surface-container-high rounded-xl px-3 py-2.5 text-xs text-on-surface focus:outline-none focus:border-primary transition-colors cursor-pointer font-medium shrink-0"
                                        >
                                            {PHONE_PREFIXES.map((p) => (
                                                <option key={p.value} value={p.value} className="bg-surface-container text-on-surface">
                                                    {p.label}
                                                </option>
                                            ))}
                                            {!PHONE_PREFIXES.some((p) => p.value === phonePrefix) && phonePrefix && (
                                                <option value={phonePrefix} className="bg-surface-container text-on-surface">
                                                    {phonePrefix}
                                                </option>
                                            )}
                                        </select>
                                        <div className="relative flex-1">
                                            <input
                                                id="settings-phone"
                                                type="tel"
                                                autoComplete="tel-national"
                                                placeholder="np. 601 234 567"
                                                value={phoneBody}
                                                onChange={(e) => setPhoneBody(e.target.value)}
                                                className="w-full bg-surface-input border border-surface-container-high rounded-xl pl-3.5 pr-10 py-2.5 text-xs text-on-surface focus:outline-none focus:border-primary transition-colors"
                                            />
                                            <Phone className="absolute right-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-on-surface-variant/40 pointer-events-none" />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center justify-end pt-3 border-t border-surface-container-high/60">
                                <button
                                    type="submit"
                                    disabled={isPending}
                                    className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold uppercase tracking-wider transition-colors shadow-md shadow-primary/10 cursor-pointer disabled:opacity-50 flex items-center gap-2 min-h-11"
                                >
                                    {isPending ? (
                                        <>
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            <span>Zapisywanie...</span>
                                        </>
                                    ) : (
                                        <>
                                            <Check className="w-3.5 h-3.5" />
                                            <span>Zapisz dane</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </form>
                    </section>

                    <FavoriteBarberCard
                        favoriteBarber={user.favoriteBarber ?? null}
                        barbers={barbers}
                        className="w-full"
                    />
                </div>

                <div className="xl:col-span-6 space-y-6">
                    <section className="bg-surface-container border border-surface-container-high rounded-2xl p-6 sm:p-7 shadow-xl space-y-6">
                        <div className="flex items-center justify-between pb-4 border-b border-surface-container-high/60">
                            <div>
                                <span className="text-xs font-bold uppercase tracking-label text-primary block mb-1">
                                    Dostęp i Logowanie
                                </span>
                                <h2 className="font-headline font-bold text-lg text-on-surface">
                                    Bezpieczeństwo konta
                                </h2>
                            </div>
                            <Lock className="w-5 h-5 text-on-surface-variant/40" />
                        </div>

                        <div className="p-4 rounded-xl bg-surface-container/40 border border-surface-container-high/60 flex items-center justify-between gap-4">
                            <div className="space-y-0.5 min-w-0">
                                <span className="text-xs font-bold text-on-surface block">
                                    Adres e-mail logowania
                                </span>
                                <span className="text-xs text-on-surface-variant truncate block font-mono">
                                    {user.email}
                                </span>
                            </div>

                            <button
                                type="button"
                                onClick={() => {
                                    setNewEmail("");
                                    setIsEmailModalOpen(true);
                                }}
                                className="px-3.5 py-2 rounded-xl bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-xs font-semibold text-on-surface hover:text-primary transition-all cursor-pointer shrink-0"
                            >
                                Zmień e-mail
                            </button>
                        </div>

                        <form onSubmit={handleChangePassword} className="space-y-3 pt-1">
                            <span className="text-xs font-bold text-on-surface block">
                                Zmiana hasła
                            </span>
                            <div className="space-y-1 sm:max-w-[calc(50%-0.375rem)]">
                                <label htmlFor="settings-current-password" className="block text-xs uppercase font-bold tracking-wider text-on-surface-variant">
                                    Obecne hasło
                                </label>
                                <input
                                    id="settings-current-password"
                                    type="password"
                                    required
                                    autoComplete="current-password"
                                    value={currentPassword}
                                    onChange={(e) => setCurrentPassword(e.target.value)}
                                    className="w-full min-h-11 bg-surface-input border border-surface-container-high rounded-xl px-3.5 py-2 text-xs text-on-surface focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary transition-colors"
                                />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <label htmlFor="settings-new-password" className="block text-xs uppercase font-bold tracking-wider text-on-surface-variant">
                                        Nowe hasło
                                    </label>
                                    <div className="relative">
                                        <input
                                            id="settings-new-password"
                                            type="password"
                                            required
                                            minLength={8}
                                            autoComplete="new-password"
                                            placeholder="Min. 8 znaków"
                                            value={newPassword}
                                            onChange={(e) => setNewPassword(e.target.value)}
                                            className="w-full bg-surface-input border border-surface-container-high rounded-xl px-3.5 py-2 text-xs text-on-surface focus:outline-none focus:border-primary transition-colors"
                                        />
                                        <KeyRound className="absolute right-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-on-surface-variant/40" />
                                    </div>
                                </div>

                                <div className="space-y-1">
                                    <label htmlFor="settings-confirm-password" className="block text-xs uppercase font-bold tracking-wider text-on-surface-variant">
                                        Powtórz nowe hasło
                                    </label>
                                    <div className="relative">
                                        <input
                                            id="settings-confirm-password"
                                            type="password"
                                            required
                                            autoComplete="new-password"
                                            placeholder="Powtórz hasło"
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            className="w-full bg-surface-input border border-surface-container-high rounded-xl px-3.5 py-2 text-xs text-on-surface focus:outline-none focus:border-primary transition-colors"
                                        />
                                        <KeyRound className="absolute right-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-on-surface-variant/40" />
                                    </div>
                                </div>
                            </div>

                            <div className="flex justify-end pt-1">
                                <button
                                    type="submit"
                                    disabled={isPending || !newPassword || !currentPassword}
                                    className="px-4 py-2 rounded-xl bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-xs font-semibold text-on-surface hover:text-primary transition-colors cursor-pointer disabled:opacity-50"
                                >
                                    {isPending ? "Zapisywanie..." : "Zaktualizuj hasło"}
                                </button>
                            </div>
                        </form>

                    </section>

                    <section id="notifications" className="bg-surface-container border border-surface-container-high rounded-2xl p-6 sm:p-7 shadow-xl space-y-6 scroll-mt-24">
                        <div className="flex items-center justify-between pb-4 border-b border-surface-container-high/60">
                            <div>
                                <span className="text-xs font-bold uppercase tracking-label text-primary block mb-1">
                                    Powiadomienia
                                </span>
                                <h2 className="font-headline font-bold text-lg text-on-surface">
                                    Centrum powiadomień
                                </h2>
                            </div>
                            <Bell className="w-5 h-5 text-primary" />
                        </div>

                        <MarketingConsentPanel />
                    </section>
                </div>
            </div>

            {isEmailModalOpen && (
                <div className="fixed inset-0 z-50 bg-modal-backdrop backdrop-blur-sm flex p-3 sm:p-4 overflow-y-auto overscroll-contain animate-in fade-in duration-200">
                    <div className="m-auto bg-surface-container-low border border-surface-container-high rounded-2xl max-w-md w-full p-5 sm:p-6 text-on-surface shadow-2xl space-y-5 relative">
                        <div className="flex items-center justify-between pb-3 border-b border-surface-container-high/60">
                            <div className="flex items-center gap-2.5">
                                <Mail className="w-5 h-5 text-primary" />
                                <h3 className="font-headline font-bold text-base text-on-surface">
                                    Zmiana adresu e-mail
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsEmailModalOpen(false)}
                                className="text-on-surface-variant hover:text-on-surface min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl transition-colors cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleSaveEmail} className="space-y-4">
                            <div className="space-y-1.5">
                                <label htmlFor="settings-current-email" className="block text-xs uppercase font-bold tracking-wider text-on-surface-variant">
                                    Dotychczasowy e-mail
                                </label>
                                <input
                                    id="settings-current-email"
                                    type="email"
                                    disabled
                                    value={user.email}
                                    className="w-full bg-surface-container/30 border border-surface-container-high/60 rounded-xl px-3.5 py-2.5 text-xs text-on-surface-variant cursor-not-allowed opacity-80"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <label htmlFor="settings-new-email" className="block text-xs uppercase font-bold tracking-wider text-on-surface-variant">
                                    Nowy adres e-mail
                                </label>
                                <input
                                    id="settings-new-email"
                                    type="email"
                                    required
                                    placeholder="np. nowy.email@example.com"
                                    value={newEmail}
                                    onChange={(e) => setNewEmail(e.target.value)}
                                    className="w-full bg-surface-input border border-surface-container-high rounded-xl px-3.5 py-2.5 text-xs text-on-surface focus:outline-none focus:border-primary"
                                />
                                <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                                    Na nowy adres zostanie wysłana wiadomość z linkiem potwierdzającym zmianę adresu.
                                </p>
                            </div>

                            <div className="flex items-center justify-end gap-3 pt-3 border-t border-surface-container-high/60">
                                <button
                                    type="button"
                                    onClick={() => setIsEmailModalOpen(false)}
                                    className="px-4 py-2.5 rounded-xl bg-surface-container-high text-xs font-semibold text-on-surface hover:bg-surface-bright transition-colors cursor-pointer"
                                >
                                    Anuluj
                                </button>
                                <button
                                    type="submit"
                                    disabled={isPending || !newEmail}
                                    className="inline-flex px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer shadow-md shadow-primary/10 disabled:opacity-50 min-h-11 items-center justify-center"
                                >
                                    {isPending ? "Wysyłanie..." : "Zapisz i wyślij link"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {isDeleteModalOpen && (
                <div className="fixed inset-0 z-50 bg-modal-backdrop backdrop-blur-sm flex p-3 sm:p-4 overflow-y-auto overscroll-contain animate-in fade-in duration-200">
                    <div className="m-auto bg-surface-container-low border border-danger-border rounded-2xl max-w-md w-full p-5 sm:p-6 text-on-surface shadow-2xl space-y-5 relative">
                        <div className="flex items-center justify-between pb-3 border-b border-surface-container-high/60">
                            <div className="flex items-center gap-2.5 text-danger-fg">
                                <Trash2 className="w-5 h-5" />
                                <h3 className="font-headline font-bold text-base text-on-surface">
                                    Potwierdzenie usunięcia konta
                                </h3>
                            </div>
                            <button
                                type="button"
                                disabled={isDeletingAccount}
                                onClick={() => setIsDeleteModalOpen(false)}
                                className="text-on-surface-variant hover:text-on-surface min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl transition-colors cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="space-y-3 text-xs leading-relaxed text-on-surface-variant">
                            <p className="text-on-surface font-semibold">
                                Czy na pewno chcesz trwale usunąć swoje konto?
                            </p>
                            <p>
                                Ta operacja jest <strong className="text-danger-fg">nieodwracalna</strong>. Twoje dane profilowe, historia rezerwacji, opinie oraz aktywna subskrypcja zostaną bezpowrotnie usunięte z systemu Fresh Cut.
                            </p>
                        </div>

                        <div className="flex items-center justify-end gap-3 pt-3 border-t border-surface-container-high/60">
                            <button
                                type="button"
                                disabled={isDeletingAccount}
                                onClick={() => setIsDeleteModalOpen(false)}
                                className="px-4 py-2.5 rounded-xl bg-surface-container-high text-xs font-semibold text-on-surface hover:bg-surface-bright transition-colors cursor-pointer disabled:opacity-50"
                            >
                                Anuluj
                            </button>
                            <button
                                type="button"
                                disabled={isDeletingAccount}
                                onClick={handleConfirmDeleteAccount}
                                className={btnDanger()}
                            >
                                {isDeletingAccount ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                                        <span>Usuwanie konta...</span>
                                    </>
                                ) : (
                                    <>
                                        <Trash2 className="w-4 h-4" aria-hidden />
                                        <span>Tak, usuń konto na stałe</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <section className="pt-6 border-t border-surface-container-high/60">
                <div className="w-full overflow-hidden select-none p-3 -my-3">
                <div className="relative w-full h-11">
                    <motion.button
                        type="button"
                        onPointerEnter={(e) => {
                            if (e.pointerType === "touch") return;
                            if (deleteEvadeStep < 4) {
                                triggerEvadeStep();
                            }
                        }}
                        onClick={(e) => {
                            if (deleteEvadeStep < 4) {
                                e.preventDefault();
                                triggerEvadeStep();
                                return;
                            }
                            setIsDeleteModalOpen(true);
                        }}
                        animate={{
                            left:
                                deleteEvadeStep === 0
                                    ? "100%"
                                    : deleteEvadeStep === 1
                                        ? "50%"
                                        : deleteEvadeStep === 2
                                            ? "0%"
                                            : deleteEvadeStep === 3
                                                ? "50%"
                                                : "100%",
                            x:
                                deleteEvadeStep === 0
                                    ? "-100%"
                                    : deleteEvadeStep === 1
                                        ? "-50%"
                                        : deleteEvadeStep === 2
                                            ? "0%"
                                            : deleteEvadeStep === 3
                                                ? "-50%"
                                                : "-100%",
                        }}
                        transition={{
                            duration: 0.75,
                            ease: [0.25, 1, 0.5, 1],
                        }}
                        className={`absolute top-0 whitespace-nowrap ${btnDanger()} ${deleteEvadeStep === 4 ? "active:scale-95" : ""}`}
                    >
                        <Trash2 className="w-4 h-4" aria-hidden />
                        <span>Usuń konto</span>
                    </motion.button>
                </div>
                </div>
            </section>
        </div>
    );
}
