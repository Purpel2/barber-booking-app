import Image from "next/image";
import { Scissors } from "lucide-react";

export type ServiceImageSource = {
    name?: string;
    imageUrl?: string | null;
    service?: {
        name: string;
        imageUrl: string | null;
    };
};

export type ServiceCatalogEntry = { name: string; imageUrl: string | null };

export type ServiceThumbnailSize = "sm" | "md" | "lg";

interface ServiceThumbnailProps {
    services: ServiceImageSource[];
    catalog?: ServiceCatalogEntry[];
    size?: ServiceThumbnailSize;
    className?: string;
    alt?: string;
}

const COMBO_FALLBACK: Record<string, string[]> = {
    "strzyżenie męskie + broda + pielęgnacja twarzy": [
        "/images/services/mens-cut.webp",
        "/images/services/beard-trim.webp",
        "/images/services/full-service.webp",
    ],
    "strzyżenie męskie + broda": ["/images/services/mens-cut.webp", "/images/services/beard-trim.webp"],
    "golenie głowy + broda": ["/images/services/head-shave.webp", "/images/services/beard-trim.webp"],
};

function keywordImage(part: string): string | null {
    if (part.includes("golenie") && part.includes("głow")) return "/images/services/head-shave.webp";
    if (part.includes("strzyżen") || part.includes("męskie") || part.includes("włos")) return "/images/services/mens-cut.webp";
    if (part.includes("brod")) return "/images/services/beard-trim.webp";
    if (part.includes("twarz") || part.includes("pielęgnacj")) return "/images/services/full-service.webp";
    return null;
}

function nameOf(item: ServiceImageSource): string {
    return (item.service?.name ?? item.name ?? "").trim();
}

function imageOf(item: ServiceImageSource): string | null {
    if (item.service && item.service.imageUrl !== undefined) return item.service.imageUrl;
    return item.imageUrl ?? null;
}

const norm = (s: string) => s.trim().toLocaleLowerCase("pl-PL");

/**
 * Kolejność doboru zdjęć usług:
 * 1. kilka usług (wizyta): ich własne zdjęcia,
 * 2. pakiet „A + B [+ C]”: zdjęcia usług składowych z katalogu (po nazwie),
 * 3. pakiet bez katalogu: mapa statyczna, potem słowa kluczowe,
 * 4. własne zdjęcie usługi,
 * 5. brak: placeholder.
 */
export function resolveServiceImages(services: ServiceImageSource[], catalog?: ServiceCatalogEntry[]): string[] {
    if (!services || services.length === 0) return [];

    if (services.length > 1) {
        const direct = services.map(imageOf).filter((u): u is string => Boolean(u));
        if (direct.length > 0) return direct.slice(0, 3);
    }

    const name = nameOf(services[0]);
    const own = imageOf(services[0]);
    const parts = name.includes("+") ? name.split("+").map(norm).filter(Boolean) : [];

    if (parts.length >= 2) {
        if (catalog && catalog.length > 0) {
            const byName = new Map(catalog.filter((c) => c.imageUrl).map((c) => [norm(c.name), c.imageUrl as string]));
            const fromCatalog = parts.map((p) => byName.get(p) ?? null).filter((u): u is string => Boolean(u));
            if (fromCatalog.length >= 2) return fromCatalog.slice(0, 3);
        }
        const fixed = COMBO_FALLBACK[norm(name)];
        if (fixed) return fixed;
        const byKeyword = parts.map(keywordImage).filter((u): u is string => Boolean(u));
        if (byKeyword.length >= 2) return byKeyword.slice(0, 3);
    }

    return own ? [own] : [];
}

const SIZE: Record<ServiceThumbnailSize, { box: string; sizes: string; icon: string }> = {
    sm: { box: "w-10 h-10 rounded-xl", sizes: "64px", icon: "w-4 h-4" },
    md: { box: "w-12 h-12 sm:w-14 sm:h-14 rounded-xl", sizes: "96px", icon: "w-5 h-5" },
    lg: { box: "w-24 h-24 rounded-2xl", sizes: "160px", icon: "w-6 h-6" },
};

const CLIP_2 = ["polygon(0 0, 100% 0, 0 100%)", "polygon(100% 0, 100% 100%, 0 100%)"];
const CLIP_3 = [
    "polygon(0 0, 66.7% 0, 0 66.7%)",
    "polygon(66.7% 0, 100% 0, 100% 33.3%, 33.3% 100%, 0 100%, 0 66.7%)",
    "polygon(100% 33.3%, 100% 100%, 33.3% 100%)",
];

/**
 * Miniatura usługi – jedno zdjęcie albo kolaż pakietu (cięcie po przekątnej).
 * Wspólna dla strony, profilu klienta i panelu.
 */
export function ServiceThumbnail({ services, catalog, size = "md", className, alt }: ServiceThumbnailProps) {
    const images = resolveServiceImages(services, catalog);
    const s = SIZE[size];
    const label = alt ?? (nameOf(services[0] ?? {}) || "Usługa");
    const box = className
        ? `relative shrink-0 overflow-hidden ${className}`
        : `relative shrink-0 overflow-hidden border border-outline-variant/30 bg-surface-container-high ${s.box}`;

    if (images.length === 0) {
        return (
            <div className={`${box} flex items-center justify-center bg-surface-input`} role="img" aria-label={label}>
                <Scissors className={`${s.icon} text-primary/70`} aria-hidden />
            </div>
        );
    }

    if (images.length === 1) {
        return (
            <div className={box}>
                <Image src={images[0]} alt={label} fill sizes={s.sizes} className="object-cover" />
            </div>
        );
    }

    const clips = images.length === 2 ? CLIP_2 : CLIP_3;
    return (
        <div className={`${box} bg-surface-container-lowest`} role="img" aria-label={label}>
            {images.map((src, i) => (
                <Image key={`${src}-${i}`} src={src} alt="" fill sizes={s.sizes} style={{ clipPath: clips[i] }} className="object-cover" />
            ))}
            <svg className="absolute inset-0 w-full h-full pointer-events-none z-10 stroke-surface-container-lowest" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
                {images.length === 2 ? (
                    <line x1="0" y1="100" x2="100" y2="0" strokeWidth="2.5" />
                ) : (
                    <>
                        <line x1="0" y1="66.7" x2="66.7" y2="0" strokeWidth="2.5" />
                        <line x1="33.3" y1="100" x2="100" y2="33.3" strokeWidth="2.5" />
                    </>
                )}
            </svg>
        </div>
    );
}
