"use client";

import { StrikeEditorModal } from "./_components/StrikeEditorModal";
import { useState, useTransition, useMemo } from "react";
import { formatPLN } from "@/lib/format";
import Link from "next/link";
import {
    Phone,
    Mail,
    AlertTriangle,
    Lock,
    Unlock,
    Archive,
    RotateCcw,
    Sparkles,
    Eye,
    CalendarPlus,
    CalendarClock,
} from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { Avatar } from "@/lib/ui/Avatar";
import { PageHeader } from "@/app/admin/_kit/ui/PageHeader";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { CLIENT_STATUS_BADGE, noShowTone } from "@/lib/ui/status-tones";
import { DataGrid } from "@/app/admin/_kit/DataGrid";
import type { DataGridColumn, DataGridBulkAction, DataGridFilterChip } from "@/app/admin/_kit/DataGrid/types";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive/ConfirmDestructive";
import type { AdminUserListItem } from "./actions";
import {
    toggleBlockUser,
    archiveUserAccount,
    restoreUserAccount,
} from "./actions";
import { RebookClientModal } from "./_components/RebookClientModal";
import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { useViewerCan } from "@/app/admin/_components/AdminViewerProvider";

const dateFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", year: "2-digit" });
const nextFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

interface UsersClientProps {
    initialUsers: AdminUserListItem[];
    noShowLimit: number;
}

type UserFilter = "all" | "due" | "flagged" | "blocked" | "vip" | "archived";

/**
 * Baza klientów (opcjonalnie z kontami personelu): retencja (ostatnia/następna wizyta, "do ponownego umówienia"), ostrzeżenia No-Show
 * z limitem z ustawień, "Umów ponownie". Role personelu: /admin/staff/roles.
 */
export default function UsersClient({ initialUsers, noShowLimit }: UsersClientProps) {
    const canViewFinances = useViewerCan("VIEW_FINANCES");
    const [users, setUsers] = useState<AdminUserListItem[]>(initialUsers);
    const [filter, setFilter] = useState<UserFilter>("all");
    const [showStaff, setShowStaff] = useState(false);
    const [isPending, startTransition] = useTransition();

    const [rebookUserId, setRebookUserId] = useState<string | null>(null);
    const [strikeUserId, setStrikeUserId] = useState<string | null>(null);

    const [confirmModal, setConfirmModal] = useState<{
        isOpen: boolean;
        title: string;
        description: string;
        confirmText?: string;
        isDestructive?: boolean;
        action: () => Promise<void>;
    }>({
        isOpen: false,
        title: "",
        description: "",
        action: async () => {},
    });

    function handleConfirmToggleBlock(user: AdminUserListItem) {
        const actionLabel = user.isBlocked ? "odblokować" : "zablokować";
        setConfirmModal({
            isOpen: true,
            title: user.isBlocked ? "Odblokowanie konta" : "Blokada konta klienta",
            description: `Czy na pewno chcesz ${actionLabel} konto klienta ${user.fullName}? Zablokowany użytkownik nie może rezerwować nowych wizyt.`,
            confirmText: user.isBlocked ? "Odblokuj konto" : "Zablokuj konto",
            isDestructive: !user.isBlocked,
            action: async () => {
                startTransition(async () => {
                    const res = await toggleBlockUser(user.id);
                    if (res.error) {
                        notify.error(res.error);
                    } else {
                        notify.success(res.isBlocked ? "Konto zostało zablokowane." : "Konto zostało odblokowane.");
                        setUsers((prev) =>
                            prev.map((u) => (u.id === user.id ? { ...u, isBlocked: Boolean(res.isBlocked) } : u))
                        );
                    }
                    setConfirmModal((prev) => ({ ...prev, isOpen: false }));
                });
            },
        });
    }

    function handleConfirmArchive(user: AdminUserListItem) {
        setConfirmModal({
            isOpen: true,
            title: "Archiwizacja konta klienta",
            description: `Czy na pewno chcesz zarchiwizować konto klienta ${user.fullName}? Konto zostanie zanonimizowane i zablokowane, ale historia płatności i wizyt pozostanie w celach księgowych.`,
            confirmText: "Zarchiwizuj konto",
            isDestructive: true,
            action: async () => {
                startTransition(async () => {
                    const res = await archiveUserAccount(user.id);
                    if (res.error) {
                        notify.error(res.error);
                    } else {
                        notify.success("Konto zostało pomyślnie zarchiwizowane (Soft-delete).");
                        setUsers((prev) =>
                            prev.map((u) => (u.id === user.id ? { ...u, isArchived: true } : u))
                        );
                    }
                    setConfirmModal((prev) => ({ ...prev, isOpen: false }));
                });
            },
        });
    }

    function handleRestore(user: AdminUserListItem) {
        startTransition(async () => {
            const res = await restoreUserAccount(user.id);
            if (res.error) {
                notify.error(res.error);
            } else {
                notify.success("Konto klienta zostało przywrócone.");
                setUsers((prev) =>
                    prev.map((u) => (u.id === user.id ? { ...u, isArchived: false } : u))
                );
            }
        });
    }

    const visibleUsers = useMemo(() => (showStaff ? users : users.filter((u) => !u.isStaff)), [users, showStaff]);
    const staffCount = useMemo(() => users.filter((u) => u.isStaff).length, [users]);

    const filteredUsers = useMemo(() => {
        return visibleUsers.filter((u) => {
            if (filter === "due") return u.isDueForRebook;
            if (filter === "flagged") return u.noShowCount > 0;
            if (filter === "blocked") return u.isBlocked;
            if (filter === "vip") return u.isVip;
            if (filter === "archived") return u.isArchived;
            return !u.isArchived;
        });
    }, [visibleUsers, filter]);

    const allColumns: DataGridColumn<AdminUserListItem>[] = [
        {
            id: "client",
            header: "Klient",
            sortable: true,
            accessorKey: "fullName",
            cell: (user) => (
                <div className="flex items-center gap-2 min-w-0 max-w-[10.5rem]">
                    <Avatar seed={user.id}
                        src={user.avatarUrl}
                        name={user.fullName}
                        size="md"
                    />
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                            <Link
                                href={`/admin/users/${user.id}`}
                                className="font-bold text-on-surface text-xs hover:text-primary transition-colors hover:underline truncate"
                            >
                                {user.fullName}
                            </Link>
                            {user.isStaff && (
                                <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-surface-container-high text-on-surface-variant border border-outline-variant/40 shrink-0">
                                    {user.staffRoleName ?? (user.role === "ADMIN" ? "Admin" : "Personel")}
                                </span>
                            )}
                            {user.isVip && (
                                <span className="px-1.5 py-0.5 rounded text-xs font-black bg-primary/20 text-primary border border-primary/40 flex items-center gap-0.5">
                                    <Sparkles className="w-3 h-3" /> VIP
                                </span>
                            )}
                        </div>
                        <div className="hidden lg:flex text-xs text-on-surface-variant mt-0.5 items-center gap-1 min-w-0">
                            <Mail className="w-3 h-3 text-primary shrink-0" aria-hidden />
                            <span className="truncate">{user.email}</span>
                        </div>
                    </div>
                </div>
            ),
            csvAccessor: (u) => u.fullName,
        },
        {
            id: "phone",
            header: "Telefon",
            cell: (user) =>
                user.phone ? (
                    <a
                        href={`tel:${user.phone.replace(/\s+/g, "")}`}
                        className="inline-flex items-center gap-1.5 tabular-nums text-xs text-primary hover:underline whitespace-nowrap"
                        title="Kliknij, aby zadzwonić"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <Phone className="w-3.5 h-3.5" />
                        <span>{user.phone}</span>
                    </a>
                ) : (
                    <span className="text-on-surface-variant text-xs">Brak numeru</span>
                ),
            csvAccessor: (u) => u.phone || "",
        },
        {
            id: "lastVisit",
            header: "Ostatnia wizyta",
            sortable: true,
            accessorKey: "lastVisitAt",
            cell: (user) =>
                user.lastVisitAt ? (
                    <div className="text-xs">
                        <div className="text-on-surface font-medium">{dateFmt.format(new Date(user.lastVisitAt))}</div>
                        <div className="text-on-surface-variant max-w-[8.5rem] truncate">
                            {user.daysSinceLastVisit} dni temu{user.lastBarberName ? ` · ${user.lastBarberName}` : ""}
                        </div>
                        {user.isDueForRebook && (
                            <StatusBadge tone="warning" className="mt-1 whitespace-nowrap">Do umówienia</StatusBadge>
                        )}
                    </div>
                ) : (
                    <span className="text-xs text-on-surface-variant">Brak wizyt</span>
                ),
            csvAccessor: (u) => u.lastVisitAt ?? "",
        },
        {
            id: "nextVisit",
            header: "Następna wizyta",
            sortable: true,
            priority: "3xl",
            accessorKey: "nextVisitAt",
            cell: (user) =>
                user.nextVisitAt ? (
                    <span className="text-xs font-medium text-success-fg">{nextFmt.format(new Date(user.nextVisitAt))}</span>
                ) : (
                    <span className="text-xs text-on-surface-variant">–</span>
                ),
            csvAccessor: (u) => u.nextVisitAt ?? "",
        },
        {
            id: "strikes",
            header: "Ostrzeżenia",
            sortable: true,
            priority: "xl",
            accessorKey: "noShowCount",
            headerClassName: "text-center",
            className: "text-center",
            cell: (user) => {
                return (
                    <div className="inline-flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                        <StatusBadge tone={noShowTone(user.noShowCount, noShowLimit)} title={`Ostrzeżenia: ${user.noShowCount} z ${noShowLimit}`} className="tabular-nums">
                            {user.noShowCount}/{noShowLimit}
                        </StatusBadge>

                        <button
                            type="button"
                            onClick={() => setStrikeUserId(user.id)}
                            className="min-h-11 pointer-fine:min-h-8 px-2.5 inline-flex items-center justify-center rounded-xl bg-surface-container hover:bg-surface-container-high border border-surface-container-high text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer transition-colors"
                            aria-label={`Edytuj ostrzeżenia: ${user.fullName}`}
                        >
                            Edytuj
                        </button>
                    </div>
                );
            },
            csvAccessor: (u) => `${u.noShowCount}/${noShowLimit}`,
        },
        {
            id: "status",
            header: "Status konta",
            sortable: true,
            headerClassName: "text-center",
            className: "text-center",
            cell: (user) => {
                const st = CLIENT_STATUS_BADGE[user.isArchived ? "ARCHIVED" : user.isBlocked ? "BLOCKED" : "ACTIVE"];
                return <StatusBadge tone={st.tone}>{st.label}</StatusBadge>;
            },
            csvAccessor: (u) => (u.isArchived ? "Zarchiwizowane" : u.isBlocked ? "Zablokowane" : "Aktywne"),
        },
        {
            id: "visits",
            header: "Wizyty",
            sortable: true,
            accessorKey: "totalVisits",
            priority: "3xl",
            headerClassName: "text-right",
            className: "text-right font-medium text-on-surface",
            csvAccessor: (u) => u.totalVisits,
        },
        {
            id: "spent",
            header: "Obrót Klienta",
            sortable: true,
            priority: "3xl",
            headerClassName: "text-right",
            className: "text-right font-bold text-on-surface",
            cell: (user) => formatPLN(user.totalSpent ?? 0),
            csvAccessor: (u) => u.totalSpent ?? "",
        },
    ];
    const columns = canViewFinances ? allColumns : allColumns.filter((c) => c.id !== "spent");

    const bulkActions = useMemo<DataGridBulkAction[]>(() => [
        {
            id: "bulk-block",
            label: "Zablokuj zaznaczonych",
            icon: <Lock className="w-3.5 h-3.5" />,
            variant: "destructive",
            action: async (selectedIds) => {
                startTransition(async () => {
                    let count = 0;
                    for (const id of selectedIds) {
                        const res = await toggleBlockUser(id);
                        if (!res.error) count++;
                    }
                    notify.success(`Zablokowano konta (${count} użytkowników)`);
                    setUsers((prev) =>
                        prev.map((u) => (selectedIds.includes(u.id) && !u.isStaff ? { ...u, isBlocked: true } : u))
                    );
                });
            },
        },
        {
            id: "bulk-unblock",
            label: "Odblokuj zaznaczonych",
            icon: <Unlock className="w-3.5 h-3.5" />,
            variant: "default",
            action: async (selectedIds) => {
                startTransition(async () => {
                    let count = 0;
                    for (const id of selectedIds) {
                        const res = await toggleBlockUser(id);
                        if (!res.error) count++;
                    }
                    notify.success(`Odblokowano konta (${count} użytkowników)`);
                    setUsers((prev) =>
                        prev.map((u) => (selectedIds.includes(u.id) && !u.isStaff ? { ...u, isBlocked: false } : u))
                    );
                });
            },
        },
        {
            id: "bulk-archive",
            label: "Zarchiwizuj zaznaczonych",
            icon: <Archive className="w-3.5 h-3.5" />,
            variant: "outline",
            action: async (selectedIds) => {
                startTransition(async () => {
                    let count = 0;
                    for (const id of selectedIds) {
                        const res = await archiveUserAccount(id);
                        if (!res.error) count++;
                    }
                    notify.success(`Zarchiwizowano konta (${count} użytkowników)`);
                    setUsers((prev) =>
                        prev.map((u) => (selectedIds.includes(u.id) && !u.isStaff ? { ...u, isArchived: true } : u))
                    );
                });
            },
        },
    ], []);

    const filterChips = useMemo<DataGridFilterChip[]>(() => [
        {
            id: "all",
            label: "Klienci",
            count: visibleUsers.filter((u) => !u.isArchived).length,
            active: filter === "all",
            onClick: () => setFilter("all"),
        },
        {
            id: "due",
            label: "Do ponownego umówienia",
            count: visibleUsers.filter((u) => u.isDueForRebook).length,
            icon: <CalendarClock className="w-3.5 h-3.5 text-warning" />,
            active: filter === "due",
            onClick: () => setFilter("due"),
        },
        {
            id: "flagged",
            label: "Z ostrzeżeniami",
            count: visibleUsers.filter((u) => u.noShowCount > 0 && !u.isArchived).length,
            icon: <AlertTriangle className="w-3.5 h-3.5 text-warning" />,
            active: filter === "flagged",
            onClick: () => setFilter("flagged"),
        },
        {
            id: "blocked",
            label: "Zablokowani",
            count: visibleUsers.filter((u) => u.isBlocked).length,
            icon: <Lock className="w-3.5 h-3.5 text-on-surface-variant" />,
            active: filter === "blocked",
            onClick: () => setFilter("blocked"),
        },
        {
            id: "vip",
            label: "Klubowicze VIP",
            count: visibleUsers.filter((u) => u.isVip).length,
            icon: <Sparkles className="w-3.5 h-3.5 text-primary" />,
            active: filter === "vip",
            onClick: () => setFilter("vip"),
        },
        {
            id: "archived",
            label: "Archiwum",
            count: visibleUsers.filter((u) => u.isArchived).length,
            icon: <Archive className="w-3.5 h-3.5 text-on-surface-variant" />,
            active: filter === "archived",
            onClick: () => setFilter("archived"),
        },
    ], [visibleUsers, filter]);

    const renderRowActions = (user: AdminUserListItem) => (
        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
            {!user.isStaff && !user.isArchived && !user.isBlocked && user.lastVisitAt && (
                <button
                    type="button"
                    onClick={() => setRebookUserId(user.id)}
                    className={`min-h-11 px-3 inline-flex items-center gap-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        user.isDueForRebook ? "bg-primary text-on-primary border-primary" : "bg-surface-container border-surface-container-high text-on-surface hover:border-primary"
                    }`}
                    aria-label={`Umów ponownie: ${user.fullName}`}
                >
                    <CalendarPlus className="w-4 h-4" aria-hidden />
                    <span className="hidden xl:inline">Umów ponownie</span>
                </button>
            )}
            <Link
                href={`/admin/users/${user.id}`}
                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl bg-surface-container hover:bg-surface-container-high border border-surface-container-high text-primary hover:text-primary-hover transition-colors cursor-pointer"
                title="Otwórz pełną kartę klienta CRM 360°"
                aria-label="Otwórz pełną kartę klienta CRM 360°"
            >
                <Eye className="w-3.5 h-3.5" />
            </Link>

            {!user.isStaff && (
                <button
                    type="button"
                    onClick={() => handleConfirmToggleBlock(user)}
                    disabled={isPending || user.isArchived}
                    className={`min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border transition-colors cursor-pointer disabled:opacity-30 ${
                        user.isBlocked
                            ? "bg-success-bg border-success-border text-success-fg hover:bg-success/20"
                            : "bg-surface-container border-surface-container-high text-on-surface-variant hover:text-danger-fg hover:border-danger-border"
                    }`}
                    title={user.isBlocked ? "Odblokuj konto" : "Zablokuj konto"}
                    aria-label={user.isBlocked ? "Odblokuj konto" : "Zablokuj konto"}
                >
                    {user.isBlocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                </button>
            )}

            {user.isStaff ? null : user.isArchived ? (
                <button
                    type="button"
                    onClick={() => handleRestore(user)}
                    disabled={isPending}
                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl bg-surface-container hover:bg-surface-container-high border border-surface-container-high text-success cursor-pointer transition-colors"
                    title="Przywróć konto z archiwum"
                    aria-label="Przywróć konto z archiwum"
                >
                    <RotateCcw className="w-3.5 h-3.5" />
                </button>
            ) : (
                <button
                    type="button"
                    onClick={() => handleConfirmArchive(user)}
                    disabled={isPending}
                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl bg-surface-container hover:bg-surface-container-high border border-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer transition-colors"
                    title="Zarchiwizuj konto (Soft-delete)"
                    aria-label="Zarchiwizuj konto (Soft-delete)"
                >
                    <Archive className="w-3.5 h-3.5" />
                </button>
            )}
        </div>
    );

    return (
        <div className="flex flex-col gap-6 w-full">
            <PageHeader
                title="Baza Klientów Salonu"
                subtitle="Twoi klienci, ich wizyty i nieobecności"
            />

            <DataGrid<AdminUserListItem>
                data={filteredUsers}
                columns={columns}
                totalCount={filteredUsers.length}
                pageSize={25}
                searchPlaceholder="Szukaj po nazwisku, emailu, telefonie..."
                filterChips={filterChips}
                extraToolbarActions={
                    <Checkbox
                        checked={showStaff}
                        onChange={(e) => setShowStaff(e.target.checked)}
                        label={`Pokaż pracowników (${staffCount})`}
                    />
                }
                bulkActions={bulkActions}
                rowActions={renderRowActions}
                exportFilename="baza-klientow-fresh-cut"
                emptyStateMessage="Brak klientów spełniających wybrane kryteria wyszukiwania."
                emptyStateDescription="Zmień frazę szukania lub przełącz aktywny filtr kategorii."
            />

            <RebookClientModal
                userId={rebookUserId}
                onClose={() => setRebookUserId(null)}
                onBooked={(id, startIso) =>
                    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, nextVisitAt: startIso, isDueForRebook: false } : u)))
                }
            />

            <StrikeEditorModal
                userId={strikeUserId}
                onClose={() => setStrikeUserId(null)}
                onChanged={({ count, isBlocked }) =>
                    setUsers((prev) => prev.map((u) => (u.id === strikeUserId ? { ...u, noShowCount: count, isBlocked } : u)))
                }
            />

            <ConfirmDestructive
                isOpen={confirmModal.isOpen}
                onClose={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
                onConfirm={confirmModal.action}
                title={confirmModal.title}
                description={confirmModal.description}
                confirmButtonText={confirmModal.confirmText}
                isDestructive={confirmModal.isDestructive}
            />
        </div>
    );
}
