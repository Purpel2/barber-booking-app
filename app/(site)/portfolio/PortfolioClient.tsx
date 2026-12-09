"use client";

import { acquireScrollLock } from "@/lib/ui/scroll-lock";
import { useState, useRef, useEffect, MouseEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import Newsletter from "@/app/components/newsletter";
import { AnimatePresence, motion } from "motion/react";
import { X, ArrowRight, Calendar } from "lucide-react";

type Barber = { id: string; slug: string; name: string; imageUrl: string | null };

type PortfolioItem = { id: string; barberId: string; imageUrl: string };

const PORTFOLIO_IMAGE_DIMENSIONS: Record<string, { width: number; height: number }> = {
    "/images/portfolio/p1.webp": { width: 1200, height: 1800 },
    "/images/portfolio/p2.webp": { width: 1200, height: 800 },
    "/images/portfolio/p3.webp": { width: 1200, height: 800 },
    "/images/portfolio/p4.webp": { width: 1200, height: 1800 },
    "/images/portfolio/p5.webp": { width: 1200, height: 1800 },
    "/images/portfolio/p6.webp": { width: 1200, height: 2133 },
    "/images/portfolio/p7.webp": { width: 1200, height: 800 },
    "/images/portfolio/p8.webp": { width: 1200, height: 801 },
    "/images/portfolio/p9.webp": { width: 1200, height: 1600 },
    "/images/portfolio/p10.webp": { width: 1200, height: 1600 },
};

interface PortfolioCardProps {
    item: PortfolioItem;
    barber?: Barber;
    onSelect: (item: PortfolioItem) => void;
    priority?: boolean;
}

/**
 * Komponent PortfolioItemCard renderuje pojedynczą kartę portfolio z efektem powiększenia obrazu przy najechaniu myszką.
 * Umożliwia wybranie elementu portfolio poprzez kliknięcie, co wywołuje funkcję onSelect przekazaną w propsach.
 * @param item - Obiekt reprezentujący element portfolio do wyświetlenia.
 * @param barber - Opcjonalny obiekt barbera powiązanego z elementem portfolio.
 * @param onSelect - Funkcja wywoływana po kliknięciu na kartę, przekazująca wybrany element portfolio.
 * @param priority - Ładuje obraz z wysokim priorytetem (pierwsze karty widoczne bez przewijania).
 * @returns Element JSX reprezentujący kartę portfolio z efektem powiększenia obrazu.
 */
function PortfolioItemCard({ item, barber, onSelect, priority = false }: PortfolioCardProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const imgRef = useRef<HTMLImageElement>(null);
    const dimensions = PORTFOLIO_IMAGE_DIMENSIONS[item.imageUrl] || { width: 1200, height: 1600 };

    const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
        if (!containerRef.current || !imgRef.current) return;
        const { left, top, width, height } = containerRef.current.getBoundingClientRect();
        const x = (e.clientX - left) / width;
        const y = (e.clientY - top) / height;
        imgRef.current.style.transformOrigin = `${x * 100}% ${y * 100}%`;
    };

    const handleMouseLeave = () => {
        if (imgRef.current) imgRef.current.style.transformOrigin = "center center";
    };

    return (
        <div
            className="break-inside-avoid mb-6 group cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            role="button"
            tabIndex={0}
            aria-haspopup="dialog"
            aria-label={barber ? `Powiększ zdjęcie, praca: ${barber.name}` : "Powiększ zdjęcie"}
            data-testid="portfolio-item"
            onClick={() => onSelect(item)}
            onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(item);
                }
            }}
        >
            <div
                ref={containerRef}
                onMouseMove={handleMouseMove}
                onMouseLeave={handleMouseLeave}
                style={{ aspectRatio: `${dimensions.width} / ${dimensions.height}` }}
                className="relative overflow-hidden bg-surface-container-low rounded-xl shadow-lg border border-outline-variant/10 w-full"
            >
                <Image
                    ref={imgRef}
                    src={item.imageUrl}
                    alt={barber ? `Praca barbera ${barber.name}` : "Praca Fresh Cut"}
                    width={dimensions.width}
                    height={dimensions.height}
                    sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                    priority={priority}
                    className="w-full h-auto object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                />
                {barber && (
                    <div
                        data-testid="portfolio-attribution"
                        className="absolute left-3 bottom-3 inline-flex items-center gap-2 rounded-full bg-modal-backdrop backdrop-blur-sm pl-1 pr-3 py-1 text-xs font-bold text-on-surface border border-outline-variant/20"
                    >
                        {barber.imageUrl ? (
                            <Image src={barber.imageUrl} alt="" width={28} height={28} className="w-7 h-7 rounded-full object-cover" />
                        ) : (
                            <span aria-hidden className="w-7 h-7 rounded-full bg-surface-container-high" />
                        )}
                        <span>Strzygł: {barber.name}</span>
                    </div>
                )}
            </div>
        </div>
    );
}

interface PortfolioClientProps {
    initialBarbers: Barber[];
    initialItems: PortfolioItem[];
    initialBarberId?: string;
}

/**
 * Komponent PortfolioClient renderuje interaktywną galerię portfolio z możliwością filtrowania według barbera oraz powiększania zdjęć w lightboxie.
 * Użytkownik może wybrać barbera, aby zobaczyć tylko jego prace, a kliknięcie na zdjęcie otwiera je w powiększeniu wraz z możliwością umówienia wizyty.
 * @param initialBarbers - Lista początkowych barberów do wyświetlenia w filtrze.
 * @param initialItems - Lista początkowych elementów portfolio do wyświetlenia w galerii.
 * @returns Element JSX renderujący interaktywną galerię portfolio z filtrami i lightboxem.
 */
export default function PortfolioClient({
    initialBarbers,
    initialItems,
    initialBarberId,
}: PortfolioClientProps) {
    const [selectedBarber, setSelectedBarber] = useState(() =>
        initialBarberId && initialBarbers.some((b) => b.id === initialBarberId) ? initialBarberId : "all"
    );
    const [lightboxItem, setLightboxItem] = useState<PortfolioItem | null>(null);
    const dialogRef = useRef<HTMLDivElement>(null);
    const closeRef = useRef<HTMLButtonElement>(null);
    const returnFocusRef = useRef<HTMLElement | null>(null);
    const openLightbox = (item: PortfolioItem) => {
        returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setLightboxItem(item);
    };

    const filteredItems = initialItems.filter(
        (item) => selectedBarber === "all" || item.barberId === selectedBarber
    );

    const activeBarber = initialBarbers.find((b) => b.id === lightboxItem?.barberId);
    const lightboxDimensions = lightboxItem
        ? PORTFOLIO_IMAGE_DIMENSIONS[lightboxItem.imageUrl] || { width: 1200, height: 1600 }
        : { width: 1200, height: 1600 };

    const isOpen = Boolean(lightboxItem);
    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setLightboxItem(null);
                return;
            }
            if (e.key !== "Tab" || !dialogRef.current) return;
            const focusables = Array.from(
                dialogRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')
            );
            if (focusables.length === 0) return;
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            const active = document.activeElement;
            if (e.shiftKey && (active === first || !dialogRef.current.contains(active))) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && (active === last || !dialogRef.current.contains(active))) {
                e.preventDefault();
                first.focus();
            }
        };

        const releaseScroll = acquireScrollLock();
        window.addEventListener("keydown", handleKeyDown);
        const raf = requestAnimationFrame(() => closeRef.current?.focus());
        const returnTo = returnFocusRef.current;

        return () => {
            cancelAnimationFrame(raf);
            releaseScroll();
            window.removeEventListener("keydown", handleKeyDown);
            if (returnTo && document.contains(returnTo)) returnTo.focus();
        };
    }, [isOpen]);

    return (
        <div className="min-h-screen">
            <header className="pt-8 sm:pt-10 md:pt-12 pb-10 px-8 lg:px-20 max-w-7xl mx-auto">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-8">
                    <div className="max-w-2xl">
                        <span className="font-label text-primary tracking-eyebrow text-xs uppercase mb-4 block">
                            NASZE PRACE
                        </span>
                        <h1 className="font-headline text-6xl md:text-8xl font-black tracking-tighter leading-none text-on-surface mb-2">
                            PORTFOLIO
                        </h1>
                        <h2 className="font-headline text-3xl md:text-4xl text-on-surface-variant font-light">
                            Fryzury i brody z salonu
                        </h2>
                    </div>
                    <div className="md:text-right">
                        <p className="font-body text-on-surface-variant max-w-sm leading-relaxed text-sm md:text-base">
                            Zdjęcia robimy po wizytach w salonie. Wybierz barbera, żeby zobaczyć tylko jego prace, i umów się do niego jednym kliknięciem.
                        </p>
                    </div>
                </div>
            </header>

            <section className="px-4 sm:px-8 lg:px-20 mb-14 max-w-7xl mx-auto overflow-hidden">
                <div role="radiogroup" aria-label="Filtr barbera" className="flex flex-wrap justify-center gap-2 sm:gap-4 pb-4">
                    <label
                        className={`relative flex items-center gap-2 sm:gap-4 shrink-0 px-4 sm:px-8 h-12 sm:h-18 rounded-full cursor-pointer transition-all duration-300 border has-focus-visible:ring-2 has-focus-visible:ring-primary ${selectedBarber === "all"
                            ? "bg-primary border-primary text-on-primary shadow-lg shadow-primary/20"
                            : "bg-surface-container-high border-outline-variant/10 text-on-surface-variant hover:border-primary/50"
                            }`}
                    >
                        <input
                            type="radio"
                            name="barber"
                            value="all"
                            checked={selectedBarber === "all"}
                            onChange={(e) => setSelectedBarber(e.target.value)}
                            className="sr-only"
                        />
                        <span className="font-headline text-sm sm:text-base font-bold tracking-wide">
                            Wszyscy
                        </span>
                    </label>

                    {initialBarbers.map((barber) => (
                        <label
                            key={barber.id}
                            className={`flex items-center gap-2 sm:gap-4 shrink-0 pl-1.5 pr-4 sm:pl-2 sm:pr-8 h-12 sm:h-18 rounded-full cursor-pointer transition-all duration-300 border has-focus-visible:ring-2 has-focus-visible:ring-primary ${selectedBarber === barber.id
                                ? "bg-primary border-primary text-on-primary shadow-lg shadow-primary/20"
                                : "bg-surface-container-high border-outline-variant/10 text-on-surface-variant hover:border-primary/50"
                                }`}
                        >
                            <input
                                type="radio"
                                name="barber"
                                value={barber.id}
                                checked={selectedBarber === barber.id}
                                onChange={(e) => setSelectedBarber(e.target.value)}
                                className="sr-only"
                            />

                            {barber.imageUrl && (
                                <Image
                                    src={barber.imageUrl}
                                    alt={barber.name}
                                    width={48}
                                    height={48}
                                    className="w-9 h-9 sm:w-12 sm:h-12 shrink-0 rounded-full object-cover bg-background border border-outline-variant/10"
                                />
                            )}

                            <span className="font-headline text-sm sm:text-base font-bold tracking-wide">
                                {barber.name}
                            </span>
                        </label>
                    ))}
                </div>
            </section>

            <div className="px-8 lg:px-20 pb-32 max-w-7xl mx-auto min-h-[60vh] sm:min-h-[70vh] lg:min-h-187.5">
                <motion.div
                    key={selectedBarber}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, ease: "easeOut" }}
                    className="columns-1 md:columns-2 lg:columns-3 gap-6"
                >
                    {filteredItems.map((item, index) => {
                        const barber = initialBarbers.find((b) => b.id === item.barberId);
                        return (
                            <PortfolioItemCard
                                key={item.id}
                                item={item}
                                barber={barber}
                                onSelect={openLightbox}
                                priority={index < 3}
                            />
                        );
                    })}
                </motion.div>

                {filteredItems.length === 0 && (
                    <div className="text-center py-20">
                        <p className="text-on-surface-variant font-body">Tu jeszcze nie ma zdjęć. Zajrzyj wkrótce.</p>
                    </div>
                )}
            </div>

            <AnimatePresence>
                {lightboxItem && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="fixed inset-0 z-50 bg-modal-backdrop backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
                        ref={dialogRef}
                        role="dialog"
                        aria-modal="true"
                        aria-label="Podgląd zdjęcia z portfolio"
                        onClick={() => setLightboxItem(null)}
                    >
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            transition={{ duration: 0.2, ease: [0.21, 0.47, 0.32, 0.98] }}
                            className="relative max-w-3xl w-full flex flex-col items-center"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <button
                                ref={closeRef}
                                type="button"
                                onClick={() => setLightboxItem(null)}
                                className="absolute -top-12 right-0 sm:top-3 sm:right-3 z-30 w-11 h-11 rounded-full bg-modal-backdrop hover:bg-black text-on-surface hover:text-primary transition-colors flex items-center justify-center cursor-pointer border border-outline-variant/30 shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                aria-label="Zamknij"
                            >
                                <X className="w-5 h-5" aria-hidden />
                            </button>

                            <div className="relative w-full rounded-2xl overflow-hidden bg-modal-backdrop border border-outline-variant/20 shadow-2xl flex items-center justify-center max-h-[75vh]">
                                <Image
                                    src={lightboxItem.imageUrl}
                                    alt="Powiększone zdjęcie stylizacji"
                                    width={lightboxDimensions.width}
                                    height={lightboxDimensions.height}
                                    sizes="(max-width: 768px) 95vw, 800px"
                                    className="max-h-[75vh] w-auto max-w-full object-contain"
                                    priority
                                />
                            </div>

                            <div className="mt-4 w-full flex justify-center">
                                <Link
                                    href={
                                        activeBarber
                                            ? `/reservations?barber=${encodeURIComponent(activeBarber.slug)}&ref=portfolio`
                                            : "/reservations"
                                    }
                                    onClick={() => setLightboxItem(null)}
                                    className="inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary font-headline font-bold text-xs sm:text-sm uppercase tracking-widest transition-all shadow-xl shadow-primary/20 cursor-pointer"
                                >
                                    <Calendar className="w-4 h-4" />
                                    <span>{activeBarber ? `Umów się: ${activeBarber.name}` : "Umów wizytę"}</span>
                                    <ArrowRight className="w-4 h-4" />
                                </Link>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <Newsletter />
        </div>
    );
}
