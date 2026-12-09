import { Kbd } from "@/app/admin/_kit/ui/Kbd";

/**
 * Podpowiedź skrótu klawiszowego – tylko przy precyzyjnym wskaźniku (mysz / gładzik), ukryta dla czytników
 * (przycisk ma `aria-keyshortcuts`). `onPrimary`: wariant na wypełnionym przycisku głównym.
 */
export function KeyHint({ k, onPrimary = false }: { k: string; onPrimary?: boolean }) {
    if (onPrimary) {
        return (
            <span aria-hidden className="hidden pointer-fine:inline-flex">
                <kbd className="inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-md border border-on-primary/40 font-label text-xs font-medium leading-none text-on-primary">{k}</kbd>
            </span>
        );
    }
    return (
        <span aria-hidden className="hidden pointer-fine:inline-flex">
            <Kbd>{k}</Kbd>
        </span>
    );
}
