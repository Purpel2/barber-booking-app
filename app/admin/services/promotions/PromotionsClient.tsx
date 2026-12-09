"use client";

import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { PROMOTION_STATUS_BADGE } from "@/lib/ui/status-tones";
import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { useState, useTransition, useMemo } from "react";
import Link from "next/link";
import {
    Tag,
    Plus,
    Calendar,
    ToggleLeft,
    ToggleRight,
    Trash2,
    Sparkles,
    ArrowLeft,
    Copy,
    Clock,
    TrendingUp,
    Pencil,
    Tags,
    Percent,
    Crown,
    ChevronRight,
} from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { PageHeader, Modal } from "@/app/admin/_kit/ui";
import { DataGrid } from "@/app/admin/_kit/DataGrid";
import type { DataGridColumn, DataGridFilterChip } from "@/app/admin/_kit/DataGrid/types";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive/ConfirmDestructive";
import type { AdminServiceItem } from "../actions";
import { PromotionItemsBuilder } from "./_components/PromotionItemsBuilder";
import { VipPromotions } from "./_components/VipPromotions";
import type { AdminMembershipPromotion, MembershipPlanOption } from "./membership-actions";
import {
    createPromotion,
    togglePromotionStatus,
    deletePromotion,
    duplicatePromotion,
    getAdminPromotions,
    type AdminPromotionItem,
} from "./actions";
import { describeOffPeakWindow, isOffPeakPromotion } from "@/lib/promotions-shared";
import { formatPLN } from "@/lib/format";
import type { DiscountType, PromoTarget } from "@prisma/client";

interface PromotionsClientProps {
    initialPromotions: AdminPromotionItem[];
    services: AdminServiceItem[];
    vipPromotions: AdminMembershipPromotion[];
    vipPlans: MembershipPlanOption[];
}

const TARGET_LABELS: Record<PromoTarget, string> = {
    ALL_SERVICES: "Wszystkie usługi",
    CATEGORY: "Kategoria usług",
    SPECIFIC_SERVICE: "Wybrana usługa",
    ITEMS: "Wybrane usługi z cenami",
    MEMBERSHIP: "Klub VIP – pierwszy miesiąc",
};

const SERVICE_TARGETS: PromoTarget[] = ["ALL_SERVICES", "CATEGORY", "SPECIFIC_SERVICE"];

const CATEGORY_OPTIONS = [
    { key: "HAIR", label: "Włosy" },
    { key: "BEARD", label: "Broda" },
    { key: "COMBO", label: "Pakiety Combo" },
    { key: "CARE", label: "Pielęgnacja & SPA" },
];

const WEEK_DAYS = [
    { iso: 1, label: "Pn" },
    { iso: 2, label: "Wt" },
    { iso: 3, label: "Śr" },
    { iso: 4, label: "Cz" },
    { iso: 5, label: "Pt" },
    { iso: 6, label: "Sb" },
    { iso: 7, label: "Nd" },
];

const toMinute = (hhmm: string): number | null => {
    if (!/^\d{2}:\d{2}$/.test(hhmm)) return null;
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
};

/**
 * Klientowy komponent silnika promocji, przecen i rabatów salonu Fresh Cut
 * oparty na uniwersalnym standardzie DataGrid.
 */
export default function PromotionsClient({ initialPromotions, services, vipPromotions, vipPlans }: PromotionsClientProps) {
    const [isVipCreateOpen, setIsVipCreateOpen] = useState(false);
    const [promotions, setPromotions] = useState<AdminPromotionItem[]>(initialPromotions);
    const [filterStatus, setFilterStatus] = useState<"ALL" | "ACTIVE" | "EXPIRED" | "INACTIVE">("ALL");
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isTypeChooserOpen, setIsTypeChooserOpen] = useState(false);

    const [deleteModal, setDeleteModal] = useState<{
        isOpen: boolean;
        promoId: string | null;
        promoName: string;
    }>({
        isOpen: false,
        promoId: null,
        promoName: "",
    });

    const [name, setName] = useState("");
    const [discountType, setDiscountType] = useState<DiscountType>("PERCENTAGE");
    const [discountValue, setDiscountValue] = useState<number>(20);
    const [targetType, setTargetType] = useState<PromoTarget>("ALL_SERVICES");
    const [targetId, setTargetId] = useState<string>("");
    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");
    const [sendNotification, setSendNotification] = useState(true);
    const [daysOfWeek, setDaysOfWeek] = useState<number[]>([]);
    const [timeFrom, setTimeFrom] = useState("");
    const [timeTo, setTimeTo] = useState("");
    const [pickDays, setPickDays] = useState(false);
    const [pickHours, setPickHours] = useState(false);

    const [itemsBuilder, setItemsBuilder] = useState<{ open: boolean; editing: AdminPromotionItem | null; start: string; end: string }>({
        open: false,
        editing: null,
        start: "",
        end: "",
    });
    const openItemsBuilder = (editing: AdminPromotionItem | null) => {
        const today = new Date().toISOString().slice(0, 10);
        const twoWeeks = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
        setItemsBuilder({ open: true, editing, start: today, end: twoWeeks });
    };

    const [isPending, startTransition] = useTransition();

    const handleOpenModal = () => {
        const today = new Date().toISOString().slice(0, 10);
        const twoWeeks = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
        setStartDate(today);
        setEndDate(twoWeeks);
        setName("");
        setDiscountType("PERCENTAGE");
        setDiscountValue(20);
        setTargetType("ALL_SERVICES");
        setTargetId("");
        setSendNotification(true);
        setDaysOfWeek([]);
        setTimeFrom("");
        setTimeTo("");
        setPickDays(false);
        setPickHours(false);
        setIsModalOpen(true);
    };

    const handleToggle = (id: string) => {
        startTransition(async () => {
            const res = await togglePromotionStatus(id);
            if (res.error) {
                notify.error(res.error);
            } else {
                notify.success("Zaktualizowano status promocji.");
                setPromotions((prev) =>
                    prev.map((p) => (p.id === id ? { ...p, isActive: !p.isActive } : p))
                );
            }
        });
    };

    const handleConfirmDelete = (promo: AdminPromotionItem) => {
        setDeleteModal({
            isOpen: true,
            promoId: promo.id,
            promoName: promo.name,
        });
    };

    const executeDelete = async () => {
        if (!deleteModal.promoId) return;
        const idToDelete = deleteModal.promoId;

        startTransition(async () => {
            const res = await deletePromotion(idToDelete);
            if (res.error) {
                notify.error(res.error);
                setDeleteModal((prev) => ({ ...prev, isOpen: false }));
            } else {
                notify.success("Akcja promocyjna została usunięta.");
                setPromotions((prev) => prev.filter((p) => p.id !== idToDelete));
                setDeleteModal((prev) => ({ ...prev, isOpen: false }));
            }
        });
    };

    const handleDuplicate = (promoId: string) => {
        startTransition(async () => {
            const res = await duplicatePromotion(promoId);
            if (res.error) {
                notify.error(res.error);
            } else if (res.promotion) {
                notify.success(`Utworzono kopię roboczą: ${res.promotion.name}`);
                setPromotions((prev) => [res.promotion as AdminPromotionItem, ...prev]);
            }
        });
    };

    const handleCreatePromotion = (e: React.FormEvent) => {
        e.preventDefault();

        if (!name.trim()) {
            notify.error("Wprowadź nazwę promocji!");
            return;
        }

        if (Number(discountValue) <= 0) {
            notify.error("Wartość rabatu musi być większa niż zero!");
            return;
        }

        if (!startDate || !endDate) {
            notify.error("Określ zakres dat trwania promocji!");
            return;
        }

        startTransition(async () => {
            const res = await createPromotion({
                name,
                discountType,
                discountValue: Number(discountValue),
                targetType,
                targetId: targetId || undefined,
                startDate,
                endDate,
                daysOfWeek,
                startMinute: toMinute(timeFrom),
                endMinute: toMinute(timeTo),
                sendNotification,
            });

            if (res.error) {
                notify.error(res.error);
            } else {
                notify.success("Nowa akcja promocyjna została aktywowana!");
                setPromotions(await getAdminPromotions());
                setIsModalOpen(false);
            }
        });
    };

    const now = new Date().toISOString();
    const filteredPromotions = useMemo(() => {
        return promotions.filter((p) => {
            if (filterStatus === "ACTIVE") return p.isActive && p.endDate >= now;
            if (filterStatus === "EXPIRED") return p.endDate < now;
            if (filterStatus === "INACTIVE") return !p.isActive;
            return true;
        });
    }, [promotions, filterStatus, now]);

    const filterChips = useMemo<DataGridFilterChip[]>(() => [
        {
            id: "all",
            label: "Wszystkie",
            count: promotions.length,
            active: filterStatus === "ALL",
            onClick: () => setFilterStatus("ALL"),
        },
        {
            id: "active",
            label: "Aktywne",
            count: promotions.filter((p) => p.isActive && p.endDate >= now).length,
            active: filterStatus === "ACTIVE",
            onClick: () => setFilterStatus("ACTIVE"),
        },
        {
            id: "expired",
            label: "Wygasłe",
            count: promotions.filter((p) => p.endDate < now).length,
            active: filterStatus === "EXPIRED",
            onClick: () => setFilterStatus("EXPIRED"),
        },
        {
            id: "inactive",
            label: "Wyłączone",
            count: promotions.filter((p) => !p.isActive).length,
            active: filterStatus === "INACTIVE",
            onClick: () => setFilterStatus("INACTIVE"),
        },
    ], [promotions, filterStatus, now]);

    const columns = useMemo<DataGridColumn<AdminPromotionItem>[]>(() => [
        {
            id: "name",
            header: "Nazwa Promocji & Rabat",
            sortable: true,
            cell: (promo) => (
                <div className="flex items-center gap-3">
                    <span className="px-2.5 py-1 rounded-lg text-xs font-black uppercase tracking-wider bg-primary/20 text-primary border border-primary/40 shrink-0">
                        {promo.targetType === "ITEMS"
                            ? `${promo.items.length} ${promo.items.length === 1 ? "usługa" : promo.items.length < 5 ? "usługi" : "usług"}`
                            : promo.discountType === "PERCENTAGE"
                              ? `-${promo.discountValue}%`
                              : `-${promo.discountValue} zł`}
                    </span>
                    <div>
                        <div className="font-bold text-on-surface text-xs">{promo.name}</div>
                        <div className="text-xs text-on-surface-variant flex items-center gap-1.5 mt-0.5">
                            <Sparkles className="w-3.5 h-3.5 text-primary" />
                            <span>{TARGET_LABELS[promo.targetType]}</span>
                        </div>
                        {isOffPeakPromotion(promo) && (
                            <div className="text-xs text-success flex items-center gap-1.5 mt-0.5">
                                <Clock className="w-3.5 h-3.5" aria-hidden />
                                <span>Poza szczytem: {describeOffPeakWindow(promo)}</span>
                            </div>
                        )}
                    </div>
                </div>
            ),
            csvAccessor: (p) => p.name,
        },
        {
            id: "dates",
            header: "Okres Ważności",
            sortable: true,
            cell: (promo) => (
                <div className="flex items-center gap-1.5 text-xs text-on-surface-variant font-medium">
                    <Calendar className="w-3.5 h-3.5 text-primary" />
                    <span>{promo.startDate.slice(0, 10)} do {promo.endDate.slice(0, 10)}</span>
                </div>
            ),
            csvAccessor: (p) => `${p.startDate.slice(0, 10)} do ${p.endDate.slice(0, 10)}`,
        },
        {
            id: "results",
            header: "Wyniki",
            sortable: true,
            cell: (promo) => (
                <div className="text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-on-surface">
                        <TrendingUp className="w-3.5 h-3.5 text-primary" aria-hidden />
                        {formatPLN(promo.stats.revenue)}
                        <span className="font-normal text-on-surface-variant">przychodu</span>
                    </div>
                    <div className="text-on-surface-variant mt-0.5">
                        {`${promo.stats.completed} rozl. / ${promo.stats.bookings} wizyt`}{" "}
                        · rabat {formatPLN(promo.stats.discountGiven)}
                    </div>
                </div>
            ),
            csvAccessor: (p) => `${p.stats.revenue};${p.stats.discountGiven};${p.stats.completed};${p.stats.bookings}`,
        },
        {
            id: "status",
            header: "Status",
            sortable: true,
            className: "text-center",
            headerClassName: "text-center",
            cell: (promo) => {
                const st = PROMOTION_STATUS_BADGE[!promo.isActive ? "DISABLED" : promo.endDate < now ? "EXPIRED" : "ACTIVE"];
                return <StatusBadge tone={st.tone}>{st.label}</StatusBadge>;
            },
            csvAccessor: (p) => (!p.isActive ? "Wyłączona" : p.endDate < now ? "Wygasła" : "Aktywna"),
        },
    ], [now]);

    const renderRowActions = (promo: AdminPromotionItem) => (
        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
            <button
                type="button"
                onClick={() => handleToggle(promo.id)}
                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface cursor-pointer transition-colors"
                title={promo.isActive ? "Dezaktywuj promocję" : "Aktywuj promocję"}
                aria-label={promo.isActive ? "Dezaktywuj promocję" : "Aktywuj promocję"}
            >
                {promo.isActive ? (
                    <ToggleRight className="w-5 h-5 text-success" />
                ) : (
                    <ToggleLeft className="w-5 h-5 text-on-surface-variant/60" />
                )}
            </button>

            {promo.targetType === "ITEMS" && (
                <button
                    type="button"
                    onClick={() => openItemsBuilder(promo)}
                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container border border-surface-container-high transition-colors cursor-pointer"
                    title="Edytuj ceny promocyjne"
                    aria-label="Edytuj ceny promocyjne"
                >
                    <Pencil className="w-3.5 h-3.5" />
                </button>
            )}

            <button
                type="button"
                onClick={() => handleDuplicate(promo.id)}
                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container border border-surface-container-high transition-colors cursor-pointer"
                title="Duplikuj promocję"
                aria-label="Duplikuj promocję"
            >
                <Copy className="w-3.5 h-3.5" />
            </button>

            <button
                type="button"
                onClick={() => handleConfirmDelete(promo)}
                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-danger-fg hover:bg-danger-bg border border-surface-container-high transition-colors cursor-pointer"
                title="Usuń promocję"
                aria-label="Usuń promocję"
            >
                <Trash2 className="w-3.5 h-3.5" />
            </button>
        </div>
    );

    return (
        <div className="flex flex-col gap-6 w-full">
            <PageHeader
                title="Silnik Promocji i Przecen"
                subtitle="Rabaty na usługi, kategorie i Klub VIP"
                breadcrumbs={[
                    { label: "Katalog Usług", href: "/admin/services" },
                    { label: "Promocje i Rabaty" },
                ]}
                actions={
                    <div className="flex items-center gap-2">
                        <Link
                            href="/admin/services"
                            className="px-3.5 py-2 bg-surface-container hover:bg-surface-container-high border border-surface-container-high text-on-surface text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Powrót do usług</span>
                        </Link>

                        <button
                            type="button"
                            onClick={() => setIsTypeChooserOpen(true)}
                            aria-haspopup="dialog"
                            className="min-h-11 px-4 py-2 bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-bold rounded-xl transition-colors flex items-center gap-2 cursor-pointer shadow-md shadow-primary/20 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                        >
                            <Plus className="w-4 h-4" aria-hidden />
                            <span>Utwórz promocję</span>
                        </button>
                    </div>
                }
            />

            <DataGrid<AdminPromotionItem>
                data={filteredPromotions}
                columns={columns}
                totalCount={filteredPromotions.length}
                pageSize={25}
                searchPlaceholder="Szukaj po nazwie promocji..."
                filterChips={filterChips}
                rowActions={renderRowActions}
                exportFilename="rejestr-promocji-fresh-cut"
                emptyStateMessage="Brak zdefiniowanych promocji spełniających wybrane kryteria."
                emptyStateDescription="Stwórz pierwszą zniżkę na wybraną usługę lub wyprzedaż sezonową w salonie."
            />

            <VipPromotions initialPromotions={vipPromotions} plans={vipPlans} createOpen={isVipCreateOpen} onCloseCreate={() => setIsVipCreateOpen(false)} />

            <Modal guardUnsavedChanges
                isOpen={isTypeChooserOpen}
                onClose={() => setIsTypeChooserOpen(false)}
                title="Utwórz promocję"
                icon={<Tag className="w-5 h-5 text-primary" />}
                size="md"
            >
                <ul className="space-y-2.5" aria-label="Typ promocji">
                    {[
                        {
                            id: "items",
                            title: "Ceny promocyjne",
                            body: "Wybierasz konkretne usługi (lub całe kategorie) i dla każdej ustalasz cenę albo rabat. Najlepsze do promocji na kilka pozycji naraz.",
                            Icon: Tags,
                            open: () => openItemsBuilder(null),
                        },
                        {
                            id: "rule",
                            title: "Rabat na usługę lub kategorię",
                            body: "Jeden rabat (% lub kwota) na usługę, kategorię albo cały cennik. Opcjonalnie tylko w wybrane dni i godziny promocji.",
                            Icon: Percent,
                            open: handleOpenModal,
                        },
                        {
                            id: "vip",
                            title: "Promocja Klubu VIP",
                            body: "Rabat (% lub kwota) na pierwszy miesiąc subskrypcji wybranych planów. Strona pokazuje promocję, a Stripe nalicza ją automatycznie w płatności.",
                            Icon: Crown,
                            open: () => setIsVipCreateOpen(true),
                        },
                    ].map((o) => (
                        <li key={o.id}>
                            <button
                                type="button"
                                onClick={() => {
                                    setIsTypeChooserOpen(false);
                                    o.open();
                                }}
                                aria-describedby={`promo-type-${o.id}`}
                                className="w-full min-h-11 text-left rounded-2xl border border-surface-container-high bg-surface-input hover:border-primary/50 p-4 flex items-start gap-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                <o.Icon className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden />
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-bold text-on-surface">{o.title}</span>
                                    <span id={`promo-type-${o.id}`} className="block text-xs text-on-surface-variant mt-0.5">
                                        {o.body}
                                    </span>
                                </span>
                                <ChevronRight className="w-4 h-4 text-on-surface-variant shrink-0 self-center" aria-hidden />
                            </button>
                        </li>
                    ))}
                </ul>
            </Modal>

            <Modal guardUnsavedChanges
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                title="Nowy rabat"
                icon={<Tag className="w-5 h-5 text-primary" />}
                size="lg"
                footer={
                    <div className="flex items-center justify-end gap-2.5 w-full">
                        <button
                            type="button"
                            onClick={() => setIsModalOpen(false)}
                            className="min-h-11 px-4 py-2 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface bg-surface-input hover:bg-surface-bright border border-surface-container-high transition-colors cursor-pointer"
                        >
                            Anuluj
                        </button>
                        <button
                            type="button"
                            onClick={handleCreatePromotion}
                            disabled={isPending}
                            className="inline-flex min-h-11 px-5 py-2 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary shadow-md shadow-primary/20 transition-colors cursor-pointer disabled:opacity-50 items-center justify-center"
                        >
                            {isPending ? "Zapisywanie..." : "Aktywuj Promocję"}
                        </button>
                    </div>
                }
            >
                <form onSubmit={handleCreatePromotion} className="space-y-4">
                    <div>
                        <label className="text-xs font-bold text-on-surface block mb-1">
                            Nazwa akcji promocyjnej *
                        </label>
                        <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="np. Wiosenna Zniżka na Combo, Happy Hours"
                            className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 py-2.5 outline-none"
                            required
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="text-xs font-bold text-on-surface block mb-1">
                                Typ rabatu *
                            </label>
                            <select
                                value={discountType}
                                onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                                className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 py-2.5 outline-none"
                            >
                                <option value="PERCENTAGE">Rabat Procentowy (%)</option>
                                <option value="FIXED_AMOUNT">Rabat Kwotowy (PLN)</option>
                            </select>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-on-surface block mb-1">
                                Wartość rabatu *
                            </label>
                            <input
                                type="number"
                                min="1"
                                step="1"
                                value={discountValue}
                                onChange={(e) => setDiscountValue(Number(e.target.value))}
                                className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 py-2.5 outline-none"
                                required
                            />
                        </div>
                    </div>

                    <div>
                        <label htmlFor="promo-target" className="text-xs font-bold text-on-surface block mb-1">
                            Czego dotyczy promocja *
                        </label>
                        <select
                            id="promo-target"
                            value={targetType}
                            onChange={(e) => {
                                const newTarget = e.target.value as PromoTarget;
                                setTargetType(newTarget);
                                if (newTarget === "SPECIFIC_SERVICE" && services[0]) {
                                    setTargetId(services[0].id);
                                } else if (newTarget === "CATEGORY") {
                                    setTargetId(CATEGORY_OPTIONS[0].key);
                                } else {
                                    setTargetId("");
                                }
                            }}
                            className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 py-2.5 outline-none"
                        >
                            {SERVICE_TARGETS.map((t) => (
                                <option key={t} value={t}>
                                    {TARGET_LABELS[t]}
                                </option>
                            ))}
                        </select>
                    </div>

                    {targetType === "CATEGORY" && (
                        <div>
                            <label htmlFor="promo-category" className="text-xs font-bold text-on-surface block mb-1">
                                Kategoria *
                            </label>
                            <select
                                id="promo-category"
                                value={targetId}
                                onChange={(e) => setTargetId(e.target.value)}
                                className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 py-2.5 outline-none"
                            >
                                {CATEGORY_OPTIONS.map((c) => (
                                    <option key={c.key} value={c.key}>
                                        {c.label}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    {targetType === "SPECIFIC_SERVICE" && (
                        <div>
                            <label className="text-xs font-bold text-on-surface block mb-1">
                                Wybierz konkretną usługę *
                            </label>
                            <select
                                value={targetId}
                                onChange={(e) => setTargetId(e.target.value)}
                                className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 py-2.5 outline-none"
                            >
                                {services.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.name} ({s.price} zł)
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="text-xs font-bold text-on-surface block mb-1">
                                Data rozpoczęcia *
                            </label>
                            <input
                                type="date"
                                value={startDate}
                                onChange={(e) => setStartDate(e.target.value)}
                                className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 py-2.5 outline-none"
                                required
                            />
                        </div>

                        <div>
                            <label className="text-xs font-bold text-on-surface block mb-1">
                                Data zakończenia *
                            </label>
                            <input
                                type="date"
                                value={endDate}
                                onChange={(e) => setEndDate(e.target.value)}
                                className="w-full bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 py-2.5 outline-none"
                                required
                            />
                        </div>
                    </div>

                    <fieldset className="rounded-2xl border border-surface-container-high p-3 space-y-3">
                        <legend className="px-1 text-xs font-bold text-on-surface">Kiedy obowiązuje rabat</legend>
                        <p className="text-xs text-on-surface-variant">
                            Liczy się termin wizyty, nie moment rezerwacji. Promocja trwa od 00:00 pierwszego do 23:59 ostatniego dnia.
                        </p>
                        {[
                            { id: "days", label: "Dni", on: pickDays, offLabel: "Codziennie", onLabel: "Wybrane dni", set: (v: boolean) => { setPickDays(v); if (!v) setDaysOfWeek([]); } },
                            { id: "hours", label: "Godziny", on: pickHours, offLabel: "Cały dzień", onLabel: "Wybrane godziny", set: (v: boolean) => { setPickHours(v); if (!v) { setTimeFrom(""); setTimeTo(""); } } },
                        ].map((g) => (
                            <div key={g.id} className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-on-surface w-16">{g.label}</span>
                                <div role="group" aria-label={g.label} className="inline-flex rounded-xl border border-surface-container-high bg-surface-input p-1">
                                    {[false, true].map((v) => (
                                        <button
                                            key={String(v)}
                                            type="button"
                                            aria-pressed={g.on === v}
                                            onClick={() => g.set(v)}
                                            className={`min-h-9 px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${g.on === v ? "bg-primary text-on-primary" : "text-on-surface-variant hover:text-on-surface"}`}
                                        >
                                            {v ? g.onLabel : g.offLabel}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        ))}
                        {pickDays && (
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dni tygodnia">
                            {WEEK_DAYS.map((d) => {
                                const on = daysOfWeek.includes(d.iso);
                                return (
                                    <button
                                        key={d.iso}
                                        type="button"
                                        aria-pressed={on}
                                        onClick={() =>
                                            setDaysOfWeek((prev) => (on ? prev.filter((x) => x !== d.iso) : [...prev, d.iso]))
                                        }
                                        className={`min-h-11 min-w-11 rounded-xl text-xs font-bold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                            on ? "bg-primary text-on-primary border-primary" : "bg-surface-input border-surface-container-high text-on-surface"
                                        }`}
                                    >
                                        {d.label}
                                    </button>
                                );
                            })}
                        </div>
                        )}
                        {pickHours && (
                        <div className="grid grid-cols-2 gap-3" role="group" aria-label="Godziny promocji">
                            <label className="text-xs font-bold text-on-surface">
                                Od
                                <input
                                    type="time"
                                    step={900}
                                    value={timeFrom}
                                    onChange={(e) => setTimeFrom(e.target.value)}
                                    className="mt-1 w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 outline-none"
                                />
                            </label>
                            <label className="text-xs font-bold text-on-surface">
                                Do
                                <input
                                    type="time"
                                    step={900}
                                    value={timeTo}
                                    onChange={(e) => setTimeTo(e.target.value)}
                                    className="mt-1 w-full min-h-11 bg-surface-input border border-surface-container-high focus:border-primary text-on-surface text-xs rounded-xl px-3 outline-none"
                                />
                            </label>
                        </div>
                        )}
                    </fieldset>

                    <div className="flex items-center gap-2 pt-2">
                        <Checkbox bare
                            id="send-promo-notif"
                            checked={sendNotification}
                            onChange={(e) => setSendNotification(e.target.checked)}
                        />
                        <label htmlFor="send-promo-notif" className="text-xs text-on-surface cursor-pointer select-none">
                            Wyślij powiadomienie do zarejestrowanych klientów w panelu
                        </label>
                    </div>
                </form>
            </Modal>

            <ConfirmDestructive
                isOpen={deleteModal.isOpen}
                onClose={() => setDeleteModal((prev) => ({ ...prev, isOpen: false }))}
                onConfirm={executeDelete}
                title="Usuń Akcję Promocyjną"
                description={`Czy na pewno chcesz bezpowrotnie usunąć promocję "${deleteModal.promoName}"? Klienci przestaną otrzymywać naliczony rabat.`}
                confirmButtonText="Usuń Promocję"
                isDestructive={true}
            />
            {itemsBuilder.open && (
                <PromotionItemsBuilder
                    services={services}
                    promotions={promotions}
                    editing={itemsBuilder.editing}
                    defaultStart={itemsBuilder.start}
                    defaultEnd={itemsBuilder.end}
                    onClose={() => setItemsBuilder((b) => ({ ...b, open: false }))}
                    onSaved={async () => {
                        setItemsBuilder((b) => ({ ...b, open: false }));
                        setPromotions(await getAdminPromotions());
                    }}
                />
            )}
        </div>
    );
}
