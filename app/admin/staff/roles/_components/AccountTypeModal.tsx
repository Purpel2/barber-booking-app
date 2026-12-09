"use client";

import { useEffect, useState, useTransition } from "react";
import { Search, UserPlus, X } from "lucide-react";
import { Avatar } from "@/lib/ui/Avatar";
import { Modal } from "@/app/admin/_kit/ui";
import { notify } from "@/lib/ui/notify";
import { searchAccountsForAccessAction, setAccountTypeAction, type AccountSearchItem, type StaffRoleItem } from "../../actions";

type AccountType = "USER" | "STAFF" | "ADMIN";
const TYPE_LABEL: Record<AccountType, string> = { USER: "Klient (bez panelu)", STAFF: "Pracownik", ADMIN: "Administrator" };

/**
 * Typ konta i rola pracownicza dla istniejącego konta.
 * `preset` = edycja osoby z zespołu; bez niego = wyszukanie konta (np. klienta, który zostaje pracownikiem).
 */
export function AccountTypeModal({
    isOpen,
    preset,
    roles,
    onClose,
    onSaved,
}: {
    isOpen: boolean;
    preset: AccountSearchItem | null;
    roles: StaffRoleItem[];
    onClose: () => void;
    onSaved: () => void;
}) {
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<AccountSearchItem[]>([]);
    const [picked, setPicked] = useState<AccountSearchItem | null>(preset);
    const [type, setType] = useState<AccountType>(preset?.role ?? "STAFF");
    const [roleId, setRoleId] = useState(roles[0]?.id ?? "");
    const [isPending, startTransition] = useTransition();

    const [lastPreset, setLastPreset] = useState(preset);
    if (lastPreset !== preset) {
        setLastPreset(preset);
        setPicked(preset);
        setType(preset?.role ?? "STAFF");
    }

    useEffect(() => {
        if (!isOpen || preset) return;
        const t = setTimeout(async () => setResults(await searchAccountsForAccessAction(query)), 250);
        return () => clearTimeout(t);
    }, [query, isOpen, preset]);

    const close = () => {
        setQuery("");
        setResults([]);
        setPicked(preset);
        onClose();
    };

    const save = () => {
        if (!picked) return;
        startTransition(async () => {
            const res = await setAccountTypeAction({ userId: picked.id, role: type, staffRoleId: type === "STAFF" ? roleId || null : null });
            if (res.error) return void notify.error(res.error);
            notify.success(`${picked.fullName}: ${TYPE_LABEL[type]}.`);
            onSaved();
            close();
        });
    };

    const field = "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary";

    return (
        <Modal guardUnsavedChanges
            isOpen={isOpen}
            onClose={close}
            title={preset ? `Typ konta: ${preset.fullName}` : "Dodaj osobę z istniejącego konta"}
            icon={<UserPlus className="w-5 h-5 text-primary" />}
            size="md"
            footer={
                <div className="flex justify-end gap-2 w-full">
                    <button type="button" onClick={close} className="min-h-11 px-4 rounded-xl text-xs bg-surface-input border border-surface-container-high text-on-surface-variant cursor-pointer">Anuluj</button>
                    <button type="button" onClick={save} disabled={!picked || isPending} className="inline-flex min-h-11 px-4 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary disabled:opacity-50 cursor-pointer transition-colors items-center justify-center">Zapisz</button>
                </div>
            }
        >
            <div className="space-y-4">
                {!preset && (
                    <div className="space-y-2">
                        <label className="text-xs font-bold text-on-surface block">
                            Konto
                            <span className="relative block mt-1">
                                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" aria-hidden />
                                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Imię, nazwisko lub e-mail" className={`${field} pl-9`} disabled={Boolean(picked)} />
                            </span>
                        </label>
                        {picked && (
                            <div className="flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/10 px-3 py-2">
                                <Avatar seed={picked.id} src={picked.avatarUrl ?? null} name={picked.fullName} size="sm" />
                                <span className="min-w-0 flex-1 text-xs">
                                    <span className="block font-bold text-on-surface truncate">{picked.fullName}</span>
                                    <span className="block text-on-surface-variant truncate">{picked.email ?? "brak e-maila"} · {TYPE_LABEL[picked.role]}</span>
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setPicked(null)}
                                    aria-label="Zmień wybrane konto"
                                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                    <X className="w-4 h-4" aria-hidden />
                                </button>
                            </div>
                        )}
                        {!picked && results.length > 0 && (
                            <ul className="rounded-xl border border-surface-container-high divide-y divide-surface-container-high max-h-56 overflow-y-auto">
                                {results.map((r) => (
                                    <li key={r.id}>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setPicked(r);
                                                setType(r.role === "USER" ? "STAFF" : r.role);
                                                setResults([]);
                                                setQuery("");
                                            }}
                                            className="w-full min-h-11 px-3 py-2 flex items-center gap-3 text-left text-xs cursor-pointer text-on-surface hover:bg-surface-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        >
                                            <Avatar seed={r.id} src={r.avatarUrl ?? null} name={r.fullName} size="sm" />
                                            <span className="min-w-0">
                                                <span className="font-bold">{r.fullName}</span>
                                                <span className="text-on-surface-variant"> · {r.email ?? "brak e-maila"} · {TYPE_LABEL[r.role]}</span>
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}
                <fieldset className="space-y-2">
                    <legend className="text-xs font-bold text-on-surface mb-1">Typ konta</legend>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {(Object.keys(TYPE_LABEL) as AccountType[]).map((t) => (
                            <button
                                key={t}
                                type="button"
                                aria-pressed={type === t}
                                onClick={() => setType(t)}
                                className={`min-h-11 px-3 rounded-xl text-xs font-bold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                    type === t ? "bg-primary text-on-primary border-primary" : "bg-surface-input border-surface-container-high text-on-surface-variant"
                                }`}
                            >
                                {TYPE_LABEL[t]}
                            </button>
                        ))}
                    </div>
                </fieldset>
                {type === "STAFF" && (
                    <label className="text-xs font-bold text-on-surface block">
                        Rola pracownicza
                        <select value={roleId} onChange={(e) => setRoleId(e.target.value)} className={`${field} mt-1`}>
                            <option value="">Bez roli (tylko uprawnienia indywidualne)</option>
                            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                        </select>
                    </label>
                )}
                {type === "USER" && picked && picked.role !== "USER" && (
                    <p className="text-xs text-warning-fg rounded-xl border border-warning-border bg-warning-bg p-2">Konto straci dostęp do panelu, a uprawnienia indywidualne zostaną wyczyszczone.</p>
                )}
            </div>
        </Modal>
    );
}
