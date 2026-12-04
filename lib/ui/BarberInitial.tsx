/**
 * Zastępuje zdjęcie barbera pierwszą literą jego imienia na tle karty; rozmiar litery ustala `className`.
 */
export function BarberInitial({ name, className = "" }: { name: string; className?: string }) {
    const letter = name.trim().charAt(0).toLocaleUpperCase("pl-PL") || "?";
    return (
        <div
            role="img"
            aria-label={name}
            className={`absolute inset-0 flex items-center justify-center bg-surface-container-high text-primary font-headline font-black select-none ${className}`}
        >
            <span aria-hidden>{letter}</span>
        </div>
    );
}
