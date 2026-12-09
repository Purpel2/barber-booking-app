"use client";

import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { useState, useTransition } from "react";
import { MessageSquare } from "lucide-react";
import { Modal } from "@/lib/ui/Modal";
import { notify } from "@/lib/ui/notify";
import { sendClientMessageAction } from "../../actions";
import { field } from "./format";

/**
 * Jedna wiadomość do klienta: zawsze w aplikacji, opcjonalnie e-mail.
 * Zastępuje wybór 4 "typów" powiadomień (ANNOUNCEMENT/APPOINTMENT/PROMOTION/CANCELLATION).
 */
export function ClientMessageComposer({
    isOpen,
    onClose,
    userId,
    clientName,
    hasEmail,
    optedOut,
}: {
    isOpen: boolean;
    onClose: () => void;
    userId: string;
    clientName: string;
    hasEmail: boolean;
    optedOut: boolean;
}) {
    const [title, setTitle] = useState("Wiadomość z Fresh Cut");
    const [message, setMessage] = useState("");
    const [email, setEmail] = useState(false);
    const [isPending, startTransition] = useTransition();

    const send = () =>
        startTransition(async () => {
            const res = await sendClientMessageAction({ userId, title, message, email });
            if (res.error) return void notify.error(res.error);
            notify.success(`Wysłano do ${clientName}.`);
            setMessage("");
            setEmail(false);
            onClose();
        });

    const channelLocked = optedOut;

    return (
        <Modal guardUnsavedChanges
            isOpen={isOpen}
            onClose={onClose}
            title={`Wiadomość: ${clientName}`}
            icon={<MessageSquare className="w-5 h-5 text-primary" />}
            size="md"
            footer={
                <div className="flex justify-end gap-2 w-full">
                    <button type="button" onClick={onClose} className="min-h-11 px-4 rounded-xl text-xs bg-surface-input border border-surface-container-high text-on-surface-variant cursor-pointer">Anuluj</button>
                    <button type="button" onClick={send} disabled={isPending || !message.trim() || !title.trim()} className="inline-flex min-h-11 px-4 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary disabled:opacity-50 cursor-pointer transition-colors items-center justify-center">
                        {isPending ? "Wysyłanie…" : "Wyślij"}
                    </button>
                </div>
            }
        >
            <div className="space-y-3">
                <label className="text-xs font-bold text-on-surface block">
                    Tytuł
                    <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className={`${field} mt-1`} />
                </label>
                <label className="text-xs font-bold text-on-surface block">
                    Treść
                    <textarea
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        rows={4}
                        maxLength={2000}
                        className="w-full mt-1 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl p-3 outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    />
                </label>
                <fieldset className="space-y-1">
                    <legend className="text-xs font-bold text-on-surface mb-1">Kanały</legend>
                    <label className="min-h-11 flex items-center gap-2 text-xs text-on-surface-variant">
                        <Checkbox bare checked disabled /> W aplikacji (zawsze)
                    </label>
                    <label className={`min-h-11 flex items-center gap-2 text-xs ${hasEmail && !channelLocked ? "text-on-surface cursor-pointer" : "text-on-surface-variant opacity-60"}`}>
                        <Checkbox bare checked={email} disabled={!hasEmail || channelLocked} onChange={(e) => setEmail(e.target.checked)} />
                        E-mail {hasEmail ? "" : "· brak adresu"}
                    </label>
                </fieldset>
                <p className="text-xs text-on-surface-variant">
                    {channelLocked
                        ? "Klient zrezygnował z wiadomości e-mail – dostępna tylko wiadomość w aplikacji."
                        : "Wiadomość serwisowa 1:1 (termin, sprawa klienta). Promocje wysyłaj z Komunikacji – tam obowiązują zgody marketingowe."}
                </p>
            </div>
        </Modal>
    );
}
