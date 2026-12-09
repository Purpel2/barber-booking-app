"use client";

import { useState, useTransition } from "react";
import { Check, Copy, MailPlus, XCircle } from "lucide-react";
import { Modal } from "@/app/admin/_kit/ui";
import { notify } from "@/lib/ui/notify";
import { createStaffInvitationAction, revokeStaffInvitationAction, type StaffRoleItem } from "../actions";
import type { StaffInvitation } from "@/lib/staff-invitations";

interface InviteStaffModalProps {
    roles: StaffRoleItem[];
    invitations: StaffInvitation[];
    onClose: () => void;
    onChanged: () => void;
}

const dateFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** "Zaproś pracownika": link rejestracyjny z przypisaną rolą (ważny 7 dni) + lista oczekujących zaproszeń. */
export function InviteStaffModal({ roles, invitations, onClose, onChanged }: InviteStaffModalProps) {
    const [email, setEmail] = useState("");
    const [roleId, setRoleId] = useState(roles[0]?.id ?? "");
    const [created, setCreated] = useState<StaffInvitation | null>(null);
    const [emailStatus, setEmailStatus] = useState<{ status: string; error: string | null } | null>(null);
    const [copied, setCopied] = useState(false);
    const [isPending, startTransition] = useTransition();

    const pending = invitations.filter((i) => i.status === "PENDING");

    const handleCreate = (e: React.FormEvent) => {
        e.preventDefault();
        startTransition(async () => {
            const res = await createStaffInvitationAction({ email, roleId, origin: window.location.origin });
            if (res.error || !res.invite) return void notify.error(res.error ?? "Nie udało się utworzyć zaproszenia.");
            setCreated(res.invite);
            setEmailStatus({ status: res.emailStatus ?? "SKIPPED", error: res.emailError ?? null });
            setCopied(false);
            if (res.emailStatus === "SENT") notify.success(`Wysłano zaproszenie na ${res.invite.email}.`);
            onChanged();
        });
    };

    const copy = async (link: string) => {
        try {
            await navigator.clipboard.writeText(link);
            setCopied(true);
            notify.success("Link skopiowany.");
        } catch {
            notify.error("Nie udało się skopiować – zaznacz link ręcznie.");
        }
    };

    const revoke = (id: string) => {
        startTransition(async () => {
            const res = await revokeStaffInvitationAction(id);
            if (!res.success) return void notify.error(res.error ?? "Nie udało się unieważnić.");
            notify.success("Zaproszenie unieważnione.");
            onChanged();
        });
    };

    const field = "w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary";

    return (
        <Modal guardUnsavedChanges isOpen onClose={onClose} title="Zaproś pracownika" icon={<MailPlus className="w-5 h-5 text-primary" />} size="md">
            <div className="space-y-5">
                {roles.length === 0 ? (
                    <p className="text-xs text-on-surface-variant">Najpierw utwórz rolę w „Role i Uprawnienia”.</p>
                ) : (
                    <form onSubmit={handleCreate} className="space-y-3">
                        <label className="block text-xs font-bold text-on-surface">
                            E-mail pracownika
                            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={`${field} mt-1`} />
                        </label>
                        <label className="block text-xs font-bold text-on-surface">
                            Rola
                            <select value={roleId} onChange={(e) => setRoleId(e.target.value)} className={`${field} mt-1`}>
                                {roles.map((r) => (
                                    <option key={r.id} value={r.id}>
                                        {r.name}
                                        {r.isProvider ? " (przyjmuje klientów)" : ""}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <button type="submit" disabled={isPending} className="inline-flex w-full min-h-11 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold disabled:opacity-50 cursor-pointer transition-colors items-center justify-center">
                            {isPending ? "Wysyłanie…" : "Wyślij zaproszenie"}
                        </button>
                        <p className="text-xs text-on-surface-variant">
                            Link działa 7 dni i tylko dla tego adresu. Rola z „przyjmuje klientów” tworzy też profil w grafiku.
                        </p>
                    </form>
                )}

                {created && (
                    <div className="rounded-xl border border-success-border bg-success-bg p-3 space-y-2">
                        <p className="text-xs font-bold text-success-fg">Zaproszenie dla {created.email}</p>
                        <p role="status" className="text-xs text-on-surface">
                            {emailStatus?.status === "SENT"
                                ? "E-mail z linkiem został wysłany."
                                : emailStatus?.status === "FAILED"
                                  ? `E-mail nie został wysłany (${emailStatus.error}). Skopiuj link i przekaż go pracownikowi.`
                                  : "Wysyłka e-mail nie jest skonfigurowana – skopiuj link i przekaż go pracownikowi."}
                        </p>
                        <div className="flex items-center gap-2">
                            <input readOnly value={created.inviteLink} onFocus={(e) => e.currentTarget.select()} className={`${field} tabular-nums min-w-0 flex-1`} aria-label="Link zaproszenia" />
                            <button type="button" onClick={() => void copy(created.inviteLink)} className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-surface-container-high bg-surface-container text-on-surface cursor-pointer" aria-label="Kopiuj link">
                                {copied ? <Check className="w-4 h-4 text-success" aria-hidden /> : <Copy className="w-4 h-4" aria-hidden />}
                            </button>
                        </div>
                    </div>
                )}

                {pending.length > 0 && (
                    <section className="space-y-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Oczekujące ({pending.length})</h3>
                        <ul className="space-y-1.5">
                            {pending.map((i) => (
                                <li key={i.id} className="flex items-center justify-between gap-2 rounded-xl border border-surface-container-high bg-surface-input pl-3">
                                    <span className="min-w-0 text-xs">
                                        <span className="block font-bold text-on-surface truncate">{i.email}</span>
                                        <span className="block text-on-surface-variant">{i.roleName} · ważne do {dateFmt.format(new Date(i.expiresAt))}</span>
                                    </span>
                                    <button type="button" onClick={() => revoke(i.id)} disabled={isPending} className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-danger cursor-pointer" aria-label={`Unieważnij zaproszenie ${i.email}`}>
                                        <XCircle className="w-4 h-4" aria-hidden />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </div>
        </Modal>
    );
}
