"use client";

import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Edit3, Lock, Plus, ShieldCheck, Trash2, UserCog, Users } from "lucide-react";
import type { Permission } from "@prisma/client";
import { PageHeader, Modal } from "@/app/admin/_kit/ui";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive/ConfirmDestructive";
import { notify } from "@/lib/ui/notify";
import { PERMISSION_GROUPS, PERMISSION_LABEL, PERMISSION_META, ROLE_TEMPLATES, type RoleTemplate } from "@/lib/auth/permission-meta";
import {
    createStaffRole,
    deleteStaffRole,
    updateStaffRole,
    updateUserAccessAction,
    type AccountSearchItem,
    type StaffRoleItem,
    type TeamAccessUser,
} from "../actions";
import { AccountTypeModal } from "./_components/AccountTypeModal";

interface RolesClientProps {
    initialRoles: StaffRoleItem[];
    team: TeamAccessUser[];
}

import { COLOR_PRESETS, DEFAULT_ROLE_COLOR, normalizePresetColor } from "@/lib/ui/color-presets";

type RoleDraft = { id: string | null; name: string; description: string; isProvider: boolean; color: string; permissions: Permission[] };

type PendingDemotion = { lost: Permission[]; run: () => Promise<void> };

const emptyDraft = (t?: RoleTemplate): RoleDraft => ({
    id: null,
    name: t?.name ?? "",
    description: t?.description ?? "",
    isProvider: t?.isProvider ?? true,
    color: normalizePresetColor(t?.color ?? DEFAULT_ROLE_COLOR),
    permissions: t ? [...t.permissions] : [],
});

/**
 * Role i uprawnienia: lista ról z szablonami, kompletna macierz uprawnień (13) × role
 * oraz efektywne uprawnienia każdej osoby (rola + indywidualne). Zaproszenia → /admin/staff.
 */
export default function RolesClient({ initialRoles, team }: RolesClientProps) {
    const router = useRouter();
    const [roles, setRoles] = useState(initialRoles);
    const [lastInitial, setLastInitial] = useState(initialRoles);
    if (lastInitial !== initialRoles) {
        setLastInitial(initialRoles);
        setRoles(initialRoles);
    }
    const [draft, setDraft] = useState<RoleDraft | null>(null);
    const [roleToDelete, setRoleToDelete] = useState<StaffRoleItem | null>(null);
    const [accessUser, setAccessUser] = useState<TeamAccessUser | null>(null);
    const [accessRoleId, setAccessRoleId] = useState<string>("");
    const [accessCustom, setAccessCustom] = useState<Permission[]>([]);
    const [pendingDemotion, setPendingDemotion] = useState<PendingDemotion | null>(null);
    const [isPending, startTransition] = useTransition();
    const [accountModal, setAccountModal] = useState<{ preset: AccountSearchItem | null } | null>(null);

    const refresh = () => router.refresh();

    /** Zapis roli z obsługą potwierdzenia samo-degradacji. */
    const persistRole = (role: RoleDraft, confirmSelfDemotion = false) => {
        startTransition(async () => {
            const payload = {
                name: role.name,
                description: role.description,
                isProvider: role.isProvider,
                color: role.color,
                permissions: role.permissions,
            };
            if (role.id) {
                const res = await updateStaffRole(role.id, payload, { confirmSelfDemotion });
                if (res.requiresConfirmation && res.lostPermissions) {
                    setPendingDemotion({ lost: res.lostPermissions, run: async () => persistRole(role, true) });
                    return;
                }
                if (res.error) return void notify.error(res.error);
                setRoles((prev) => prev.map((r) => (r.id === role.id ? { ...r, ...payload } : r)));
                notify.success(`Zapisano rolę „${role.name}”.`);
            } else {
                const res = await createStaffRole(payload);
                if (res.error || !res.role) return void notify.error(res.error ?? "Nie udało się utworzyć roli.");
                setRoles((prev) => [...prev, res.role!]);
                notify.success(`Utworzono rolę „${role.name}”.`);
            }
            setDraft(null);
            refresh();
        });
    };

    const toggleMatrixCell = (role: StaffRoleItem, perm: Permission) => {
        const has = role.permissions.includes(perm);
        persistRole({
            id: role.id,
            name: role.name,
            description: role.description ?? "",
            isProvider: role.isProvider,
            color: role.color,
            permissions: has ? role.permissions.filter((p) => p !== perm) : [...role.permissions, perm],
        });
    };

    const openAccess = (u: TeamAccessUser) => {
        setAccessUser(u);
        setAccessRoleId(u.staffRoleId ?? "");
        setAccessCustom(u.customPermissions);
    };

    const persistAccess = (confirmSelfDemotion = false) => {
        if (!accessUser) return;
        const target = accessUser;
        startTransition(async () => {
            const res = await updateUserAccessAction({
                userId: target.id,
                staffRoleId: accessRoleId || null,
                customPermissions: accessCustom,
                confirmSelfDemotion,
            });
            if (res.requiresConfirmation && res.lostPermissions) {
                setPendingDemotion({ lost: res.lostPermissions, run: async () => persistAccess(true) });
                return;
            }
            if (res.error) return void notify.error(res.error);
            notify.success(`Zapisano uprawnienia: ${target.fullName}.`);
            setAccessUser(null);
            refresh();
        });
    };

    const executeDelete = async () => {
        if (!roleToDelete) return;
        const res = await deleteStaffRole(roleToDelete.id);
        if (res.error) notify.error(res.error);
        else {
            notify.success("Rola usunięta.");
            setRoles((prev) => prev.filter((r) => r.id !== roleToDelete.id));
        }
        setRoleToDelete(null);
    };

    const rolePermsForAccess = roles.find((r) => r.id === accessRoleId)?.permissions ?? [];
    const btn = "min-h-11 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary inline-flex items-center gap-1.5";
    const field = "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary";

    return (
        <div className="flex flex-col gap-6 w-full min-w-0">
            <PageHeader
                title="Role i Uprawnienia"
                subtitle="Kto ma dostęp do czego"
                breadcrumbs={[{ label: "Pracownicy i Grafiki", href: "/admin/staff" }, { label: "Role i Uprawnienia" }]}
                actions={
                    <button type="button" onClick={() => setDraft(emptyDraft())} className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}>
                        <Plus className="w-4 h-4" aria-hidden />
                        Nowa rola
                    </button>
                }
            />

            <section aria-labelledby="templates-heading" className="space-y-2">
                <h2 id="templates-heading" className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    Szybki start z szablonu
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                    {ROLE_TEMPLATES.map((t) => {
                        const exists = roles.some((r) => r.name.toLowerCase() === t.name.toLowerCase());
                        return (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setDraft(emptyDraft(exists ? { ...t, name: `${t.name} 2` } : t))}
                                className="text-left rounded-2xl border border-surface-container-high bg-surface-container p-4 hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                <span className="flex items-center gap-2 text-xs font-bold text-on-surface">
                                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: t.color }} aria-hidden />
                                    {t.name}
                                    {exists && <span className="text-on-surface-variant font-normal">· już istnieje</span>}
                                </span>
                                <span className="block text-xs text-on-surface-variant mt-1">{t.description}</span>
                                <span className="block text-xs text-primary mt-2">{t.permissions.length} z {PERMISSION_META.length} uprawnień</span>
                            </button>
                        );
                    })}
                </div>
            </section>

            <section aria-labelledby="matrix-heading" className="space-y-2 min-w-0">
                <h2 id="matrix-heading" className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    Macierz uprawnień ({roles.length} ról)
                </h2>
                {roles.length === 0 ? (
                    <p className="text-xs text-on-surface-variant rounded-2xl border border-surface-container-high bg-surface-container p-6 text-center">
                        Brak ról — zacznij od szablonu.
                    </p>
                ) : (
                    <div className="overflow-x-auto rounded-2xl border border-surface-container-high bg-surface-container">
                        <table className="w-full text-xs border-collapse">
                            <thead>
                                <tr className="border-b border-surface-container-high">
                                    <th scope="col" className="sticky left-0 z-10 bg-surface-container p-3 text-left min-w-56 text-on-surface-variant uppercase tracking-wider">
                                        Uprawnienie
                                    </th>
                                    {roles.map((r) => (
                                        <th key={r.id} scope="col" className="p-3 min-w-36 text-left align-bottom">
                                            <span className="flex items-center gap-1.5 font-bold text-on-surface">
                                                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: r.color }} aria-hidden />
                                                <span className="truncate">{r.name}</span>
                                            </span>
                                            <span className="flex items-center gap-1 text-on-surface-variant font-normal mt-0.5">
                                                <Users className="w-3 h-3" aria-hidden /> {r.assignedUsersCount}
                                                {r.isProvider ? " · przyjmuje" : ""}
                                            </span>
                                            <span className="flex items-center gap-1 mt-1">
                                                <button
                                                    type="button"
                                                    onClick={() => setDraft({ id: r.id, name: r.name, description: r.description ?? "", isProvider: r.isProvider, color: r.color, permissions: [...r.permissions] })}
                                                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-primary cursor-pointer"
                                                    aria-label={`Edytuj rolę ${r.name}`}
                                                >
                                                    <Edit3 className="w-4 h-4" aria-hidden />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setRoleToDelete(r)}
                                                    disabled={r.assignedUsersCount > 0}
                                                    title={r.assignedUsersCount > 0 ? "Rola ma przypisane osoby" : undefined}
                                                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-danger cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                                    aria-label={`Usuń rolę ${r.name}`}
                                                >
                                                    <Trash2 className="w-4 h-4" aria-hidden />
                                                </button>
                                            </span>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {PERMISSION_GROUPS.map((group) => (
                                    <FragmentRows key={group.title} title={group.title} colSpan={roles.length + 1}>
                                        {group.permissions.map((perm) => (
                                            <tr key={perm.key} className="border-b border-surface-container-high/50">
                                                <th scope="row" className="sticky left-0 z-10 bg-surface-container p-3 text-left font-normal">
                                                    <span className="block font-bold text-on-surface">{perm.label}</span>
                                                    <span className="block text-on-surface-variant">{perm.description}</span>
                                                </th>
                                                {roles.map((r) => {
                                                    const on = r.permissions.includes(perm.key);
                                                    return (
                                                        <td key={r.id} className="p-2">
                                                            <button
                                                                type="button"
                                                                role="switch"
                                                                aria-checked={on}
                                                                aria-label={`${perm.label} — ${r.name}`}
                                                                disabled={isPending}
                                                                onClick={() => toggleMatrixCell(r, perm.key)}
                                                                className={`min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                                                    on ? "bg-primary/20 border-primary/50 text-primary" : "bg-surface-input border-surface-container-high text-on-surface-variant/50"
                                                                }`}
                                                            >
                                                                {on ? <Check className="w-4 h-4" aria-hidden /> : <span aria-hidden>—</span>}
                                                            </button>
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        ))}
                                    </FragmentRows>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            <section aria-labelledby="team-heading" className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 id="team-heading" className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                        Dostęp osób ({team.length})
                    </h2>
                    <div className="flex flex-wrap items-center gap-3">
                        <Link href="/admin/staff" className="text-xs text-primary hover:underline">
                            Zaproszenia do zespołu
                        </Link>
                        <button type="button" onClick={() => setAccountModal({ preset: null })} className={`${btn} bg-primary text-on-primary`}>
                            <UserCog className="w-4 h-4" aria-hidden /> Dodaj z istniejącego konta
                        </button>
                    </div>
                </div>
                <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {team.map((u) => (
                        <li key={u.id} className="rounded-2xl border border-surface-container-high bg-surface-container p-4 space-y-2 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                    <p className="text-xs font-bold text-on-surface truncate">
                                        {u.fullName}
                                        {u.isCurrentUser && <span className="text-primary font-normal"> · Ty</span>}
                                    </p>
                                    <p className="text-xs text-on-surface-variant truncate">
                                        {u.role !== "ADMIN" && u.staffRoleColor && (
                                            <span className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle" style={{ backgroundColor: u.staffRoleColor }} aria-hidden />
                                        )}
                                        {u.role === "ADMIN" ? "Administrator — pełny dostęp" : u.staffRoleName ?? "Bez roli"}
                                        {u.customPermissions.length > 0 ? ` · +${u.customPermissions.length} indywidualnych` : ""}
                                    </p>
                                </div>
                                <div className="flex flex-wrap justify-end gap-1.5 shrink-0">
                                    {u.role === "STAFF" ? (
                                        <button type="button" onClick={() => openAccess(u)} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                                            <UserCog className="w-4 h-4 text-primary" aria-hidden />
                                            Dostęp
                                        </button>
                                    ) : (
                                        <span className="inline-flex items-center gap-1 text-xs text-on-surface-variant" title="Pełny dostęp">
                                            <Lock className="w-3.5 h-3.5" aria-hidden /> ADMIN
                                        </span>
                                    )}
                                    {!u.isCurrentUser && (
                                        <button
                                            type="button"
                                            onClick={() => setAccountModal({ preset: { id: u.id, fullName: u.fullName, email: u.email, role: u.role } })}
                                            className={`${btn} bg-surface-input border border-surface-container-high text-on-surface-variant`}
                                            aria-label={`Zmień typ konta: ${u.fullName}`}
                                        >
                                            Typ konta
                                        </button>
                                    )}
                                </div>
                            </div>
                            <div className="flex flex-wrap gap-1">
                                {u.effectivePermissions.length === 0 ? (
                                    <span className="text-xs text-danger">Brak uprawnień — konto nie wejdzie do panelu.</span>
                                ) : (
                                    u.effectivePermissions.map((p) => (
                                        <span
                                            key={p}
                                            className={`px-1.5 py-0.5 rounded-xl text-xs border ${
                                                u.customPermissions.includes(p) && u.role === "STAFF"
                                                    ? "border-primary/40 bg-primary/10 text-primary"
                                                    : "border-surface-container-high bg-surface-input text-on-surface-variant"
                                            }`}
                                        >
                                            {PERMISSION_LABEL[p]}
                                        </span>
                                    ))
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            </section>

            {draft && (
                <Modal guardUnsavedChanges
                    isOpen
                    onClose={() => setDraft(null)}
                    title={draft.id ? `Edycja roli: ${draft.name}` : "Nowa rola"}
                    icon={<ShieldCheck className="w-5 h-5 text-primary" />}
                    size="xl"
                    footer={
                        <div className="flex items-center justify-end gap-2 w-full">
                            <button type="button" onClick={() => setDraft(null)} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface-variant`}>
                                Anuluj
                            </button>
                            <button
                                type="button"
                                disabled={isPending || !draft.name.trim()}
                                onClick={() => persistRole(draft)}
                                className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}
                            >
                                {isPending ? "Zapisywanie…" : draft.id ? "Zapisz rolę" : "Utwórz rolę"}
                            </button>
                        </div>
                    }
                >
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label className="text-xs font-bold text-on-surface">
                                Nazwa *
                                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={`${field} mt-1`} />
                            </label>
                            <div className="text-xs font-bold text-on-surface">
                                Kolor
                                <div className="flex flex-wrap items-center gap-1 mt-1">
                                    {COLOR_PRESETS.map(({ hex: c, name: colorName }) => (
                                        <button
                                            key={c}
                                            type="button"
                                            onClick={() => setDraft({ ...draft, color: c })}
                                            aria-label={`Kolor: ${colorName}`}
                                            title={colorName}
                                            aria-pressed={draft.color === c}
                                            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl cursor-pointer"
                                        >
                                            <span className={`w-7 h-7 rounded-full flex items-center justify-center ${draft.color === c ? "ring-2 ring-on-surface ring-offset-2 ring-offset-background" : ""}`} style={{ backgroundColor: c }}>
                                                {draft.color === c && <Check className="w-3.5 h-3.5 text-on-surface" aria-hidden />}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                        <label className="block text-xs font-bold text-on-surface">
                            Opis
                            <input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} className={`${field} mt-1`} />
                        </label>
                        <label className="min-h-11 flex items-start gap-2.5 rounded-xl border border-surface-container-high bg-surface-input p-3 cursor-pointer">
                            <Checkbox bare checked={draft.isProvider} onChange={(e) => setDraft({ ...draft, isProvider: e.target.checked })} className="mt-0.5" />
                            <span>
                                <span className="block text-xs font-bold text-on-surface">Przyjmuje klientów (barber)</span>
                                <span className="block text-xs text-on-surface-variant">Zaproszona osoba dostaje profil w grafiku i „Mój fotel”.</span>
                            </span>
                        </label>
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-on-surface">
                                Uprawnienia ({draft.permissions.length} z {PERMISSION_META.length})
                            </span>
                            <button
                                type="button"
                                onClick={() =>
                                    setDraft({
                                        ...draft,
                                        permissions: draft.permissions.length === PERMISSION_META.length ? [] : PERMISSION_META.map((p) => p.key),
                                    })
                                }
                                className="min-h-11 px-2 text-xs font-bold text-primary hover:underline cursor-pointer"
                            >
                                {draft.permissions.length === PERMISSION_META.length ? "Odznacz wszystkie" : "Zaznacz wszystkie"}
                            </button>
                        </div>
                        <PermissionChecklist
                            selected={draft.permissions}
                            onToggle={(p, on) =>
                                setDraft({ ...draft, permissions: on ? [...draft.permissions, p] : draft.permissions.filter((x) => x !== p) })
                            }
                        />
                    </div>
                </Modal>
            )}

            {accessUser && (
                <Modal guardUnsavedChanges
                    isOpen
                    onClose={() => setAccessUser(null)}
                    title={`Dostęp: ${accessUser.fullName}`}
                    icon={<UserCog className="w-5 h-5 text-primary" />}
                    size="lg"
                    footer={
                        <div className="flex items-center justify-end gap-2 w-full">
                            <button type="button" onClick={() => setAccessUser(null)} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface-variant`}>
                                Anuluj
                            </button>
                            <button type="button" disabled={isPending} onClick={() => persistAccess()} className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}>
                                {isPending ? "Zapisywanie…" : "Zapisz dostęp"}
                            </button>
                        </div>
                    }
                >
                    <div className="space-y-4">
                        <label className="block text-xs font-bold text-on-surface">
                            Rola
                            <select value={accessRoleId} onChange={(e) => setAccessRoleId(e.target.value)} className={`${field} mt-1`}>
                                <option value="">— bez roli —</option>
                                {roles.map((r) => (
                                    <option key={r.id} value={r.id}>
                                        {r.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <p className="text-xs text-on-surface-variant">
                            Zaznaczone z roli są zablokowane. Dodatkowe zaznaczenia to uprawnienia indywidualne tej osoby (ponad rolę).
                        </p>
                        <PermissionChecklist
                            selected={Array.from(new Set([...rolePermsForAccess, ...accessCustom]))}
                            locked={rolePermsForAccess}
                            onToggle={(p, on) => setAccessCustom((prev) => (on ? [...prev, p] : prev.filter((x) => x !== p)))}
                        />
                    </div>
                </Modal>
            )}

            <ConfirmDestructive
                isOpen={Boolean(roleToDelete)}
                onClose={() => setRoleToDelete(null)}
                onConfirm={executeDelete}
                title="Usuń rolę"
                description={`Rola „${roleToDelete?.name ?? ""}” zostanie usunięta.`}
                confirmButtonText="Usuń rolę"
                isDestructive
            />

            <ConfirmDestructive
                isOpen={Boolean(pendingDemotion)}
                onClose={() => setPendingDemotion(null)}
                onConfirm={async () => {
                    const run = pendingDemotion?.run;
                    setPendingDemotion(null);
                    await run?.();
                }}
                title="Odbierasz uprawnienia samemu sobie"
                description={`Po zapisie stracisz: ${(pendingDemotion?.lost ?? []).map((p) => PERMISSION_LABEL[p]).join(", ")}. ${
                    pendingDemotion?.lost.includes("MANAGE_STAFF") ? "Nie cofniesz tego sam — przywrócić je może tylko inna osoba z dostępem do zespołu. " : ""
                }Kontynuować?`}
                confirmButtonText="Tak, odbierz"
                isDestructive
            />
            <AccountTypeModal
                isOpen={Boolean(accountModal)}
                preset={accountModal?.preset ?? null}
                roles={roles}
                onClose={() => setAccountModal(null)}
                onSaved={refresh}
            />
        </div>
    );
}

function FragmentRows({ title, colSpan, children }: { title: string; colSpan: number; children: React.ReactNode }) {
    return (
        <>
            <tr className="bg-surface-container-high/40">
                <th scope="colgroup" colSpan={colSpan} className="p-2 px-3 text-left text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    {title}
                </th>
            </tr>
            {children}
        </>
    );
}

function PermissionChecklist({
    selected,
    locked = [],
    onToggle,
}: {
    selected: Permission[];
    locked?: Permission[];
    onToggle: (p: Permission, on: boolean) => void;
}) {
    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {PERMISSION_GROUPS.map((g) => (
                <fieldset key={g.title} className="rounded-xl border border-surface-container-high p-3 space-y-1">
                    <legend className="px-1 text-xs font-bold uppercase tracking-wider text-on-surface-variant">{g.title}</legend>
                    {g.permissions.map((p) => {
                        const isLocked = locked.includes(p.key);
                        const on = selected.includes(p.key);
                        return (
                            <label key={p.key} className={`min-h-11 flex items-start gap-2.5 p-1.5 rounded-xl ${isLocked ? "opacity-70" : "cursor-pointer hover:bg-surface-input"}`}>
                                <Checkbox bare
                                    checked={on}
                                    disabled={isLocked}
                                    onChange={(e) => onToggle(p.key, e.target.checked)} className="mt-0.5"
                                />
                                <span>
                                    <span className="block text-xs font-bold text-on-surface">
                                        {p.label}
                                        {isLocked && <span className="font-normal text-on-surface-variant"> · z roli</span>}
                                    </span>
                                    <span className="block text-xs text-on-surface-variant">{p.description}</span>
                                </span>
                            </label>
                        );
                    })}
                </fieldset>
            ))}
        </div>
    );
}
