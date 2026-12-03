"use client";

import { useSyncExternalStore } from "react";
import { ArrowLeft } from "lucide-react";

const noop = () => () => {};

/**
 * „Wróć” tylko, gdy poprzednia strona była na naszej witrynie. Po wejściu z Google albo z linku w mailu
 * history.back() wyrzuciłoby klienta poza stronę — wtedy przycisku nie ma.
 */
export function BackIfInternal({ className }: { className: string }) {
    const internal = useSyncExternalStore(
        noop,
        () => {
            try {
                return Boolean(document.referrer) && new URL(document.referrer).origin === window.location.origin && window.history.length > 1;
            } catch {
                return false;
            }
        },
        () => false
    );
    if (!internal) return null;
    return (
        <button type="button" onClick={() => window.history.back()} className={className}>
            <ArrowLeft className="w-4 h-4" aria-hidden /> Wróć
        </button>
    );
}
