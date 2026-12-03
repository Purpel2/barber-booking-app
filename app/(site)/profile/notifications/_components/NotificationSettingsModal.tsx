"use client";

import { useEffect } from "react";
import { X, Bell } from "lucide-react";
import { MarketingConsentPanel } from "@/app/(site)/profile/_components/MarketingConsentPanel";

interface NotificationSettingsModalProps {
    isOpen: boolean;
    onClose: () => void;
}

/** Ustawienia komunikacji klienta. Zgody marketingowe są zapisywane w bazie i decydują o wysyłce. */
export default function NotificationSettingsModal({ isOpen, onClose }: NotificationSettingsModalProps) {
    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    return (
        <div
            onClick={(e) => e.target === e.currentTarget && onClose()}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm"
        >
            <div role="dialog" aria-modal="true" aria-labelledby="notif-settings-title" className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-surface-container-high bg-surface-container p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                    <h2 id="notif-settings-title" className="font-headline font-bold text-base text-on-surface flex items-center gap-2">
                        <Bell className="w-5 h-5 text-primary" aria-hidden /> Ustawienia powiadomień
                    </h2>
                    <button type="button" onClick={onClose} aria-label="Zamknij" className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface cursor-pointer">
                        <X className="w-5 h-5" aria-hidden />
                    </button>
                </div>
                <MarketingConsentPanel />
            </div>
        </div>
    );
}
