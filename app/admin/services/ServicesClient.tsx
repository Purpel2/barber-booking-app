"use client";

import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { useState, useTransition, useMemo, useRef, useCallback } from "react";
import { formatPLN } from "@/lib/format";
import Link from "next/link";
import {
    Scissors,
    Plus,
    Eye,
    EyeOff,
    Edit3,
    Tag,
    Clock,
    Upload,
    Copy,
    Loader2,
    PhoneCall,
    Grid3x3,
    List,
} from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { PageHeader, Modal } from "@/app/admin/_kit/ui";
import { DataGrid } from "@/app/admin/_kit/DataGrid";
import type { DataGridColumn, DataGridBulkAction, DataGridFilterChip } from "@/app/admin/_kit/DataGrid/types";
import type { AdminServiceItem } from "./actions";
import { ServicePricingMatrix } from "./_components/ServicePricingMatrix";
import { ServiceThumbnail } from "@/lib/ui/ServiceThumbnail";
import {
    createService,
    updateService,
    toggleServiceVisibility,
    duplicateService,
    uploadServiceImageAction,
    getAdminServices,
} from "./actions";
import type { ServiceCategory } from "@prisma/client";
import { SERVICE_CATEGORY_LABEL } from "@/lib/services/category";
import { SLOT_STEP, slotGridFit } from "@/lib/booking/slot-grid";
import { compressToWebp } from "@/lib/ui/compress-image";

const SERVICE_IMAGE_MAX_DIMENSION = 800;

interface ServicesClientProps {
    initialServices: AdminServiceItem[];
}

const CATEGORY_NAMES: Record<ServiceCategory, string> = SERVICE_CATEGORY_LABEL;

/**
 * Klientowy komponent zarządzania ofertą usług salonu, ich widocznością (isActive) i kategoriami
 * oparty na uniwersalnym standardzie DataGrid.
 */
export default function ServicesClient({ initialServices }: ServicesClientProps) {
    const [services, setServices] = useState<AdminServiceItem[]>(initialServices);
    const serviceCatalog = useMemo(() => services.map((x) => ({ name: x.name, imageUrl: x.imageUrl ?? null })), [services]);
    const [selectedCategory, setSelectedCategory] = useState<string>("ALL");

    const [isServiceModalOpen, setIsServiceModalOpen] = useState(false);
    const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
    const [name, setName] = useState("");
    const [category, setCategory] = useState<ServiceCategory>("HAIR");
    const [description, setDescription] = useState("");
    const [price, setPrice] = useState<number>(100);
    const [duration, setDuration] = useState<number>(45);
    const [bufferTime, setBufferTime] = useState<number>(15);
    const gridFit = slotGridFit(duration, bufferTime);
    const [imageUrl, setImageUrl] = useState("");
    const [isOnlineBookable, setIsOnlineBookable] = useState(true);
    const [isAddon, setIsAddon] = useState(false);
    const [isVipRefresh, setIsVipRefresh] = useState(false);
    const [addonForIds, setAddonForIds] = useState<string[]>([]);
    const [comboItemIds, setComboItemIds] = useState<string[]>([]);
    const [isUploadingImage, setIsUploadingImage] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [activeView, setActiveView] = useState<"catalog" | "matrix">("catalog");

    const refreshServices = useCallback(() => {
        getAdminServices()
            .then(setServices)
            .catch(() => undefined);
    }, []);

    const [isPending, startTransition] = useTransition();

    const handleImageFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith("image/")) {
            notify.error("Wybierz poprawny plik graficzny (JPG, PNG, WebP).");
            return;
        }

        if (file.size > 5 * 1024 * 1024) {
            notify.error("Rozmiar pliku nie może przekraczać 5 MB.");
            return;
        }

        setIsUploadingImage(true);
        void (async () => {
            try {
                const blob = await compressToWebp(file, SERVICE_IMAGE_MAX_DIMENSION);
                const formData = new FormData();
                formData.append("file", blob, `${file.name.replace(/\.[^/.]+$/, "") || "usluga"}.webp`);
                const res = await uploadServiceImageAction(formData);
                if (res.success && res.url) {
                    setImageUrl(res.url);
                    notify.success("Zdjęcie usługi zapisane.");
                } else {
                    notify.error(res.error || "Nie udało się przesłać zdjęcia.");
                }
            } catch {
                notify.error("Nie udało się odczytać lub wysłać pliku graficznego.");
            } finally {
                setIsUploadingImage(false);
            }
        })();
    };

    const openCreateServiceModal = useCallback(() => {
        setEditingServiceId(null);
        setName("");
        setCategory("HAIR");
        setDescription("");
        setPrice(100);
        setDuration(45);
        setBufferTime(15);
        setImageUrl("");
        setIsOnlineBookable(true);
        setIsAddon(false);
        setIsVipRefresh(false);
        setAddonForIds([]);
        setComboItemIds([]);
        setIsServiceModalOpen(true);
    }, []);

    const openEditServiceModal = useCallback((s: AdminServiceItem) => {
        setEditingServiceId(s.id);
        setName(s.name);
        setCategory(s.category);
        setDescription(s.description);
        setPrice(s.price);
        setDuration(s.duration);
        setBufferTime(s.bufferTime);
        setImageUrl(s.imageUrl || "");
        setIsOnlineBookable(s.isOnlineBookable);
        setIsAddon(s.isAddon);
        setIsVipRefresh(s.isVipRefresh);
        setAddonForIds(s.addonForIds);
        setComboItemIds(s.comboItemIds ?? []);
        setIsServiceModalOpen(true);
    }, []);

    const handleToggleVisibility = useCallback((serviceId: string) => {
        startTransition(async () => {
            const res = await toggleServiceVisibility(serviceId);
            if (res.error) {
                notify.error(res.error);
            } else {
                notify.success(
                    res.isActive
                        ? "Usługa jest teraz widoczna w ofercie salonu."
                        : "Usługa została ukryta przed klientami."
                );
                setServices((prev) =>
                    prev.map((s) => (s.id === serviceId ? { ...s, isActive: Boolean(res.isActive) } : s))
                );
            }
        });
    }, []);

    const handleDuplicateService = useCallback((serviceId: string) => {
        startTransition(async () => {
            const res = await duplicateService(serviceId);
            if (res.error) {
                notify.error(res.error);
            } else if (res.service) {
                notify.success(`Utworzono kopię roboczą: ${res.service.name}`);
                setServices((prev) => [res.service as AdminServiceItem, ...prev]);
            }
        });
    }, []);

    const handleSaveService = (e: React.FormEvent) => {
        e.preventDefault();

        if (!name.trim()) {
            notify.error("Wprowadź nazwę usługi!");
            return;
        }

        const payload = {
            name,
            category,
            description,
            price: Number(price),
            duration: Number(duration),
            bufferTime: Number(bufferTime),
            imageUrl: imageUrl.trim() || undefined,
            isOnlineBookable,
            isAddon,
            isVipRefresh,
            addonForIds: isAddon ? addonForIds : [],
            comboItemIds: category === "COMBO" ? comboItemIds : [],
        };

        startTransition(async () => {
            if (editingServiceId) {
                const res = await updateService(editingServiceId, payload);
                if (res.error) {
                    notify.error(res.error);
                } else {
                    notify.success("Usługa została zaktualizowana!");
                    refreshServices();
                    setIsServiceModalOpen(false);
                }
            } else {
                const res = await createService(payload);
                if (res.error) {
                    notify.error(res.error);
                } else {
                    notify.success("Nowa usługa została dodana do katalogu!");
                    refreshServices();
                    setIsServiceModalOpen(false);
                }
            }
        });
    };

    const filteredServices = useMemo(() => {
        return services.filter((s) => {
            return selectedCategory === "ALL" || s.category === selectedCategory;
        });
    }, [services, selectedCategory]);

    const filterChips = useMemo<DataGridFilterChip[]>(() => [
        {
            id: "all",
            label: "Wszystkie",
            count: services.length,
            active: selectedCategory === "ALL",
            onClick: () => setSelectedCategory("ALL"),
        },
        ...(Object.keys(CATEGORY_NAMES) as ServiceCategory[]).map((cat) => ({
            id: cat,
            label: CATEGORY_NAMES[cat],
            count: services.filter((s) => s.category === cat).length,
            active: selectedCategory === cat,
            onClick: () => setSelectedCategory(cat),
        })),
    ], [services, selectedCategory]);

    const columns = useMemo<DataGridColumn<AdminServiceItem>[]>(() => [
        {
            id: "service",
            header: "Usługa",
            sortable: true,
            cell: (service) => (
                <div className="flex items-center gap-3">
                    <ServiceThumbnail services={[service]} catalog={serviceCatalog} size="sm" />
                    <div>
                        <div className="font-bold text-on-surface text-xs hover:text-primary transition-colors">
                            {service.name}
                        </div>
                        <div className="text-xs text-on-surface-variant line-clamp-1 max-w-sm mt-0.5">
                            {service.description || "Brak opisu"}
                        </div>
                        {(service.isAddon || !service.isOnlineBookable) && (
                            <div className="flex flex-wrap gap-1 mt-1">
                                {service.isAddon && (
                                    <span className="px-1.5 py-0.5 rounded-xl text-xs font-bold bg-primary/15 text-primary border border-primary/30">
                                        Dodatek
                                    </span>
                                )}
                                {!service.isOnlineBookable && (
                                    <span className="px-1.5 py-0.5 rounded-xl text-xs font-bold bg-surface-container-high text-on-surface-variant border border-surface-container-high inline-flex items-center gap-1">
                                        <PhoneCall className="w-3 h-3" aria-hidden />
                                        Tylko telefonicznie
                                    </span>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            ),
            csvAccessor: (s) => s.name,
        },
        {
            id: "category",
            header: "Kategoria",
            sortable: true,
            headerClassName: "text-center",
            className: "text-center align-middle",
            cell: (service) => (
                <span className="inline-flex items-center justify-center text-center leading-tight max-w-36 px-2.5 py-1 rounded-xl text-xs font-semibold bg-surface-container-high text-on-surface border border-surface-container-high">
                    {CATEGORY_NAMES[service.category] || service.category}
                </span>
            ),
            csvAccessor: (s) => CATEGORY_NAMES[s.category] || s.category,
        },
        {
            id: "duration",
            header: "Czas & Bufor",
            sortable: true,
            cell: (service) => (
                <div className="flex items-center gap-1.5 text-xs text-on-surface-variant font-medium">
                    <Clock className="w-3.5 h-3.5 text-primary" />
                    <span>{service.duration} min</span>
                    {service.bufferTime > 0 && (
                        <span className="text-on-surface-variant/60">
                            (+{service.bufferTime}m bufor)
                        </span>
                    )}
                </div>
            ),
            csvAccessor: (s) => `${s.duration} min (+${s.bufferTime}m)`,
        },
        {
            id: "price",
            header: "Cena",
            sortable: true,
            className: "text-right",
            headerClassName: "text-right",
            cell: (service) => (
                <div>
                    <div className="font-headline font-bold text-xs text-on-surface">
                        {service.priceFrom !== service.priceTo
                            ? `od ${formatPLN(service.priceFrom)}`
                            : formatPLN(service.priceFrom)}
                    </div>
                    {service.priceFrom !== service.priceTo && (
                        <span className="text-xs text-on-surface-variant block">
                            do {formatPLN(service.priceTo)} · baza {formatPLN(service.price)}
                        </span>
                    )}
                    {service.promoBadge && (
                        <span className="text-xs font-bold text-primary block">
                            {service.promoBadge}
                        </span>
                    )}
                </div>
            ),
            csvAccessor: (s) => (s.priceFrom !== s.priceTo ? `od ${s.priceFrom}` : s.price),
        },
        {
            id: "reservations",
            header: "Rezerwacje",
            sortable: true,
            priority: "lg",
            className: "text-right",
            headerClassName: "text-right",
            cell: (service) => (
                <span className="text-xs font-medium text-on-surface">
                    {service.reservationsCount}
                </span>
            ),
            csvAccessor: (s) => s.reservationsCount,
        },
        {
            id: "status",
            header: "Widoczność",
            sortable: true,
            className: "text-center",
            headerClassName: "text-center",
            cell: (service) => (
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        handleToggleVisibility(service.id);
                    }}
                    className={`min-h-11 px-2.5 py-1 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${service.isActive
                            ? "bg-success-bg text-success-fg border border-success-border hover:bg-success/20"
                            : "bg-surface-container text-on-surface-variant border border-surface-container-high hover:bg-surface-container-high"
                        }`}
                    title={service.isActive ? "Usługa w ofercie (kliknij by ukryć)" : "Usługa ukryta (kliknij by pokazać)"}
                >
                    <span className={`w-1.5 h-1.5 rounded-full ${service.isActive ? "bg-success" : "bg-on-surface-variant"}`} />
                    <span>{service.isActive ? "W ofercie" : "Ukryta"}</span>
                </button>
            ),
            csvAccessor: (s) => (s.isActive ? "W ofercie" : "Ukryta"),
        },
    ], [handleToggleVisibility, serviceCatalog]);

    const bulkActions = useMemo<DataGridBulkAction[]>(() => [
        {
            id: "bulk-activate",
            label: "Aktywuj w ofercie",
            icon: <Eye className="w-3.5 h-3.5" />,
            variant: "default",
            action: async (selectedIds) => {
                startTransition(async () => {
                    for (const id of selectedIds) {
                        const s = services.find((srv) => srv.id === id);
                        if (s && !s.isActive) {
                            await toggleServiceVisibility(id);
                        }
                    }
                    notify.success(`Zaktualizowano widoczność (${selectedIds.length} usług)`);
                    setServices((prev) =>
                        prev.map((s) => (selectedIds.includes(s.id) ? { ...s, isActive: true } : s))
                    );
                });
            },
        },
        {
            id: "bulk-hide",
            label: "Ukryj w ofercie",
            icon: <EyeOff className="w-3.5 h-3.5" />,
            variant: "destructive",
            action: async (selectedIds) => {
                startTransition(async () => {
                    for (const id of selectedIds) {
                        const s = services.find((srv) => srv.id === id);
                        if (s && s.isActive) {
                            await toggleServiceVisibility(id);
                        }
                    }
                    notify.success(`Ukryto zaznaczone usługi (${selectedIds.length})`);
                    setServices((prev) =>
                        prev.map((s) => (selectedIds.includes(s.id) ? { ...s, isActive: false } : s))
                    );
                });
            },
        },
    ], [services]);

    const renderRowActions = (service: AdminServiceItem) => (
        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
            <button
                type="button"
                onClick={() => handleDuplicateService(service.id)}
                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container border border-surface-container-high transition-colors cursor-pointer"
                title="Duplikuj usługę"
                aria-label="Duplikuj usługę"
            >
                <Copy className="w-3.5 h-3.5" />
            </button>

            <button
                type="button"
                onClick={() => openEditServiceModal(service)}
                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container border border-surface-container-high transition-colors cursor-pointer"
                title="Edytuj usługę"
                aria-label="Edytuj usługę"
            >
                <Edit3 className="w-3.5 h-3.5" />
            </button>
        </div>
    );

    return (
        <div className="flex flex-col gap-6 w-full">
            <PageHeader
                title="Katalog Usług Salonu"
                subtitle="Cennik, czas trwania i widoczność usług"
                actions={
                    <div className="flex items-center gap-2">

                        <Link
                            href="/admin/services/promotions"
                            className="px-3.5 py-2 bg-surface-container hover:bg-surface-container-high border border-surface-container-high hover:border-primary text-on-surface text-xs font-bold rounded-xl transition-colors flex items-center gap-2 cursor-pointer shadow-xs"
                        >
                            <Tag className="w-4 h-4 text-primary" />
                            <span className="hidden sm:inline">Promocje i Rabaty</span>
                        </Link>

                        <button
                            type="button"
                            onClick={openCreateServiceModal}
                            className="min-h-11 px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary text-xs font-bold rounded-xl transition-colors flex items-center gap-2 cursor-pointer shadow-md shadow-primary/20 shrink-0"
                        >
                            <Plus className="w-4 h-4" />
                            <span>Dodaj Usługę</span>
                        </button>
                    </div>
                }
            />

            <div role="tablist" aria-label="Widok katalogu" className="flex items-center gap-2">
                {([
                    { id: "catalog", label: "Katalog usług", icon: List },
                    { id: "matrix", label: "Cennik zespołu (Usługi × Barberzy)", icon: Grid3x3 },
                ] as const).map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={activeView === tab.id}
                        onClick={() => setActiveView(tab.id)}
                        className={`min-h-11 px-4 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${activeView === tab.id
                                ? "bg-primary text-on-primary"
                                : "bg-surface-container border border-surface-container-high text-on-surface-variant hover:text-on-surface"
                            }`}
                    >
                        <tab.icon className="w-4 h-4" aria-hidden />
                        {tab.label}
                    </button>
                ))}
            </div>

            {activeView === "matrix" && <ServicePricingMatrix onChanged={refreshServices} catalog={serviceCatalog} />}

            {activeView === "catalog" && (
                <DataGrid<AdminServiceItem>
                    data={filteredServices}
                    columns={columns}
                    totalCount={filteredServices.length}
                    pageSize={25}
                    searchPlaceholder="Szukaj usługi po nazwie lub opisie..."
                    filterChips={filterChips}
                    bulkActions={bulkActions}
                    rowActions={renderRowActions}
                    exportFilename="katalog-uslug-fresh-cut"
                    emptyStateMessage="Brak usług spełniających wybrane kryteria wyszukiwania."
                    emptyStateDescription="Zmień kategorię lub frazę w wyszukiwarce, aby wyświetlić usługi."
                />
            )}

            <Modal guardUnsavedChanges
                isOpen={isServiceModalOpen}
                onClose={() => setIsServiceModalOpen(false)}
                title={editingServiceId ? "Edytuj Usługę" : "Nowa Usługa w Ofercie"}
                icon={<Scissors className="w-5 h-5 text-primary" />}
                size="lg"
                footer={
                    <div className="flex items-center justify-end gap-2.5 w-full">
                        <button
                            type="button"
                            onClick={() => setIsServiceModalOpen(false)}
                            className="min-h-11 px-4 py-2 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface bg-surface-input hover:bg-surface-bright border border-surface-container-high transition-colors cursor-pointer"
                        >
                            Anuluj
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveService}
                            disabled={isPending || isUploadingImage}
                            className="min-h-11 px-5 py-2 rounded-xl text-xs font-bold bg-primary text-on-primary hover:bg-primary-hover shadow-md shadow-primary/20 transition-colors cursor-pointer disabled:opacity-50"
                        >
                            {isPending ? "Zapisywanie..." : editingServiceId ? "Zapisz Zmiany" : "Utwórz Usługę"}
                        </button>
                    </div>
                }
            >
                <form onSubmit={handleSaveService} className="space-y-4">
                    <div>
                        <label className="text-xs font-bold text-on-surface block mb-1">
                            Nazwa usługi *
                        </label>
                        <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="np. Strzyżenie Męskie Klasyczne"
                            className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 py-2.5 outline-none transition-colors"
                            required
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="text-xs font-bold text-on-surface block mb-1">
                                Kategoria *
                            </label>
                            <select
                                value={category}
                                onChange={(e) => setCategory(e.target.value as ServiceCategory)}
                                className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 py-2.5 outline-none transition-colors"
                            >
                                {(Object.keys(CATEGORY_NAMES) as ServiceCategory[]).map((cat) => (
                                    <option key={cat} value={cat}>
                                        {CATEGORY_NAMES[cat]}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-on-surface block mb-1">
                                Cena bazowa (PLN) *
                            </label>
                            <input
                                type="number"
                                min="0"
                                step="1"
                                value={price}
                                onChange={(e) => setPrice(Number(e.target.value))}
                                className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 py-2.5 outline-none transition-colors"
                                required
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label htmlFor="service-duration" className="text-xs font-bold text-on-surface block mb-1">
                                Czas trwania usługi (minuty) *
                            </label>
                            <input
                                id="service-duration"
                                aria-describedby={gridFit.idleMinutes > 0 ? "service-grid-warning" : undefined}
                                type="number"
                                min="10"
                                step="5"
                                value={duration}
                                onChange={(e) => setDuration(Number(e.target.value))}
                                className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 py-2.5 outline-none transition-colors"
                                required
                            />
                        </div>

                        <div>
                            <label htmlFor="service-buffer" className="text-xs font-bold text-on-surface block mb-1">
                                Bufor po wizycie (minuty)
                            </label>
                            <input
                                id="service-buffer"
                                type="number"
                                min="0"
                                max="120"
                                step="5"
                                value={bufferTime}
                                onChange={(e) => setBufferTime(Number(e.target.value))}
                                aria-describedby="service-buffer-help"
                                className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 py-2.5 outline-none transition-colors"
                            />
                            <p id="service-buffer-help" className="text-xs text-on-surface-variant mt-1">
                                Domyślnie 15 min. Czas na sprzątanie stanowiska — blokuje kalendarz po wizycie, klient go nie widzi
                                i za niego nie płaci. Przy kilku usługach w jednej wizycie liczy się raz (najdłuższy bufor).
                            </p>
                        </div>
                    </div>
                    {gridFit.idleMinutes > 0 && (
                        <div
                            id="service-grid-warning"
                            role="status"
                            data-testid="service-grid-warning"
                            className="rounded-xl border border-warning-border bg-warning-bg p-3 text-xs text-warning-fg"
                        >
                            <p className="font-bold">
                                Czas + bufor = {gridFit.blockMinutes} min — nie jest wielokrotnością {SLOT_STEP} min.
                            </p>
                            <p className="mt-0.5">
                                Wizyty startują co {SLOT_STEP} min, więc po każdej takiej usłudze {gridFit.idleMinutes} min zostanie niewykorzystane.
                                {gridFit.suggestions.length > 0 && <> Przy obecnym buforze dopasowane czasy to: {gridFit.suggestions.join(" lub ")} min.</>}
                                {" "}Zapis jest możliwy — to tylko ostrzeżenie.
                            </p>
                        </div>
                    )}

                    <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <legend className="sr-only">Dostępność usługi</legend>
                        <label className="min-h-11 flex items-start gap-2.5 rounded-xl border border-surface-container-high bg-surface-input p-3 cursor-pointer">
                            <Checkbox bare
                                checked={!isOnlineBookable}
                                onChange={(e) => setIsOnlineBookable(!e.target.checked)} className="mt-0.5"
                            />
                            <span>
                                <span className="block text-xs font-bold text-on-surface">Dostępne tylko telefonicznie</span>
                                <span className="block text-xs text-on-surface-variant">
                                    Klient widzi ją w cenniku, ale nie wybierze jej w rezerwacji online — umawia ją recepcja (telefon, na miejscu)
                                    w kalendarzu panelu. Dla usług wymagających konsultacji lub dłuższego bloku. Niezależne od „W ofercie”.
                                </span>
                            </span>
                        </label>
                        <label className="min-h-11 flex items-start gap-2.5 rounded-xl border border-surface-container-high bg-surface-input p-3 cursor-pointer">
                            <Checkbox bare
                                checked={isAddon}
                                onChange={(e) => setIsAddon(e.target.checked)} className="mt-0.5"
                            />
                            <span>
                                <span className="block text-xs font-bold text-on-surface">Usługa dodatkowa</span>
                                <span className="block text-xs text-on-surface-variant">
                                    Np. broda, mycie głowy — rezerwowana tylko razem z usługą główną.
                                </span>
                            </span>
                        </label>
                        <label className="min-h-11 flex items-start gap-2.5 rounded-xl border border-surface-container-high bg-surface-input p-3 cursor-pointer sm:col-span-2">
                            <Checkbox bare checked={isVipRefresh} onChange={(e) => setIsVipRefresh(e.target.checked)} className="mt-0.5" />
                            <span>
                                <span className="block text-xs font-bold text-on-surface">Odświeżenie w pakiecie VIP</span>
                                <span className="block text-xs text-on-surface-variant">
                                    Np. „Szybkie odświeżenie” — klient VIP rozlicza ją z puli odświeżeń, nie z darmowych wizyt.
                                </span>
                            </span>
                        </label>
                    </fieldset>

                    {category === "COMBO" && (
                        <fieldset>
                            <legend className="text-xs font-bold text-on-surface mb-1">W pakiecie (usługi składowe)</legend>
                            <p className="text-xs text-on-surface-variant mb-2">
                                Gdy klient wybierze te usługi osobno, kreator zaproponuje taniej ten pakiet. Puste = bez podpowiedzi.
                            </p>
                            <div className="flex flex-wrap gap-2">
                                {services
                                    .filter((sv) => sv.category !== "COMBO" && sv.id !== editingServiceId)
                                    .map((sv) => {
                                        const checked = comboItemIds.includes(sv.id);
                                        return (
                                            <label
                                                key={sv.id}
                                                className={`min-h-11 inline-flex items-center gap-2 px-3 rounded-xl border text-xs cursor-pointer ${checked ? "border-primary bg-primary/10 text-primary" : "border-surface-container-high bg-surface-input text-on-surface"
                                                    }`}
                                            >
                                                <Checkbox bare
                                                    checked={checked}
                                                    onChange={(e) =>
                                                        setComboItemIds((prev) => (e.target.checked ? [...prev, sv.id] : prev.filter((x) => x !== sv.id)))
                                                    }
                                                />
                                                {sv.name}
                                            </label>
                                        );
                                    })}
                            </div>
                        </fieldset>
                    )}

                    {isAddon && (
                        <fieldset>
                            <legend className="text-xs font-bold text-on-surface mb-1">Pasuje do usług głównych *</legend>
                            <div className="flex flex-wrap gap-2">
                                {services
                                    .filter((sv) => !sv.isAddon && sv.id !== editingServiceId)
                                    .map((sv) => {
                                        const checked = addonForIds.includes(sv.id);
                                        return (
                                            <label
                                                key={sv.id}
                                                className={`min-h-11 inline-flex items-center gap-2 px-3 rounded-xl border text-xs cursor-pointer ${checked ? "border-primary bg-primary/10 text-primary" : "border-surface-container-high bg-surface-input text-on-surface"
                                                    }`}
                                            >
                                                <Checkbox bare
                                                    checked={checked}
                                                    onChange={(e) =>
                                                        setAddonForIds((prev) =>
                                                            e.target.checked ? [...prev, sv.id] : prev.filter((x) => x !== sv.id)
                                                        )
                                                    }
                                                />
                                                {sv.name}
                                            </label>
                                        );
                                    })}
                            </div>
                        </fieldset>
                    )}

                    <div>
                        <label className="text-xs font-bold text-on-surface block mb-1">
                            Opis usługi
                        </label>
                        <textarea
                            rows={3}
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Krótki opis zabiegu, stosowane kosmetyki lub zalecenia..."
                            className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl p-3 outline-none transition-colors"
                        />
                    </div>

                    <div>
                        <label className="text-xs font-bold text-on-surface block mb-1">
                            Zdjęcie usługi (Supabase Storage)
                        </label>
                        <div className="flex items-center gap-3">
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*"
                                onChange={handleImageFileUpload}
                                className="hidden"
                            />
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={isUploadingImage}
                                className="min-h-11 px-3.5 py-2 rounded-xl text-xs font-bold bg-surface-input hover:bg-surface-bright border border-surface-container-high text-on-surface flex items-center gap-2 cursor-pointer transition-colors"
                            >
                                {isUploadingImage ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin text-primary" />
                                        <span>Przesyłanie...</span>
                                    </>
                                ) : (
                                    <>
                                        <Upload className="w-4 h-4 text-primary" />
                                        <span>Wgraj plik ze zdjęciem</span>
                                    </>
                                )}
                            </button>
                            {imageUrl && (
                                <span className="text-xs text-success font-medium flex items-center gap-1">
                                    Zdjęcie załączone
                                </span>
                            )}
                        </div>
                    </div>
                </form>
            </Modal>

        </div>
    );
}
