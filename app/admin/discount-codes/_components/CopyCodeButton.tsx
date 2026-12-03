"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { notify } from "@/lib/ui/notify";

/** Kopiowanie kodu do schowka (np. do wiadomości dla klienta). */
export function CopyCodeButton({ code, label = false }: { code: string; label?: boolean }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
        } catch {
            notify.error("Nie udało się skopiować — zaznacz kod ręcznie.");
        }
    };
    return (
        <button
            type="button"
            onClick={copy}
            aria-label={`Kopiuj kod ${code}`}
            className="min-h-11 min-w-11 px-2 inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-bold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
            {copied ? <Check className="w-4 h-4 text-success-fg" aria-hidden /> : <Copy className="w-4 h-4" aria-hidden />}
            {label && (copied ? "Skopiowano" : "Kopiuj")}
        </button>
    );
}
