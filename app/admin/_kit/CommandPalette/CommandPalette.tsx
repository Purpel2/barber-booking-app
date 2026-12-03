"use client";

import React, { useState, useEffect, useRef } from "react";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { useRouter } from "next/navigation";
import { Search, PlusCircle, Clock, X, Footprints, CalendarRange, CalendarOff, Zap } from "lucide-react";
import { getFilteredNavItems } from "@/lib/admin/nav";
import { hasPermission, type CurrentUserWithStaff } from "@/lib/auth/has-permission";
import {
    CALENDAR_QUICK_ACTION_EVENT,
    filterPaletteCommands,
    type CalendarQuickAction,
    type PaletteScope,
} from "@/lib/admin/command-palette";

export interface CommandItem {
    id: string;
    title: string;
    subtitle?: string;
    icon: React.ReactNode;
    category: "Szybka akcja" | "Nawigacja" | "Klienci & Usługi";
    kind: "nav" | "action";
    action: () => void;
    keywords?: string[];
}

interface CommandPaletteProps {
    customActions?: CommandItem[];
    user?: CurrentUserWithStaff | null;
}

/**
 * Globalna paleta poleceń (Command Palette) panelu Fresh Cut.
 * Aktywowana skrótem Ctrl/Cmd + K, kliknięciem paska w nagłówku lub zdarzeniem "open-command-palette".
 * Integruje szybkie akcje salonu oraz wyszukiwarkę modułów opartą na jednolitym nav.ts z filtrem uprawnień.
 */
export function CommandPalette({ customActions = [], user }: CommandPaletteProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [selectedIndex, setSelectedIndex] = useState(0);
    const router = useRouter();
    const inputRef = useRef<HTMLInputElement>(null);

    const [scope, setScope] = useState<PaletteScope>("nav");

    const runCalendarAction = (action: CalendarQuickAction) => {
        if (window.location.pathname === "/admin/calendar") {
            window.dispatchEvent(new CustomEvent(CALENDAR_QUICK_ACTION_EVENT, { detail: action }));
        } else {
            router.push(`/admin/calendar?action=${action}`);
        }
    };
    const can = (perm: Parameters<typeof hasPermission>[1]) => Boolean(user && hasPermission(user, perm));

    const quickActions: CommandItem[] = [
        ...(can("MANAGE_APPOINTMENTS")
            ? [
                  {
                      id: "action-walkin",
                      title: "Walk-in",
                      subtitle: "Klient bez rezerwacji — wolny barber teraz",
                      icon: <Footprints className="w-4 h-4 text-primary" />,
                      category: "Szybka akcja" as const,
                      kind: "action" as const,
                      action: () => runCalendarAction("walkin"),
                      keywords: ["walkin", "z ulicy", "teraz", "klient"],
                  },
                  {
                      id: "action-new-appointment",
                      title: "Nowa wizyta",
                      subtitle: "Rezerwacja na wybrany dzień i godzinę",
                      icon: <PlusCircle className="w-4 h-4 text-primary" />,
                      category: "Szybka akcja" as const,
                      kind: "action" as const,
                      action: () => runCalendarAction("new"),
                      keywords: ["rezerwacja", "umów", "wizyta", "dodaj"],
                  },
              ]
            : []),
        ...(can("MANAGE_SCHEDULES")
            ? [
                  {
                      id: "action-block",
                      title: "Blokada czasu",
                      subtitle: "Przerwa, szkolenie lub spotkanie w kalendarzu",
                      icon: <Clock className="w-4 h-4 text-warning-fg" />,
                      category: "Szybka akcja" as const,
                      kind: "action" as const,
                      action: () => runCalendarAction("block"),
                      keywords: ["blokada", "przerwa", "fotel", "stanowisko"],
                  },
                  {
                      id: "action-month-plan",
                      title: "Zmiana grafiku",
                      subtitle: "Plan miesiąca zespołu",
                      icon: <CalendarRange className="w-4 h-4 text-primary" />,
                      category: "Szybka akcja" as const,
                      kind: "action" as const,
                      action: () => router.push("/admin/staff?tab=grafik"),
                      keywords: ["grafik", "zmiany", "plan", "miesiąc", "dyżur"],
                  },
                  {
                      id: "action-schedule-exception",
                      title: "Wyjątek w grafiku",
                      subtitle: "Nieobecność lub zmienione godziny barbera",
                      icon: <CalendarOff className="w-4 h-4 text-warning-fg" />,
                      category: "Szybka akcja" as const,
                      kind: "action" as const,
                      action: () => router.push("/admin/staff?tab=exceptions"),
                      keywords: ["urlop", "choroba", "nieobecność", "wyjątek", "l4"],
                  },
              ]
            : []),
    ];

    const navItems = getFilteredNavItems({ user });
    const navCommands: CommandItem[] = navItems.map((item) => {
        const Icon = item.icon;
        return {
            id: item.id,
            title: item.label,
            subtitle: item.description,
            icon: <Icon className="w-4 h-4 text-primary" />,
            category: "Nawigacja",
            kind: "nav",
            action: () => router.push(item.href),
            keywords: [item.label.toLowerCase(), item.group.toLowerCase()],
        };
    });

    const allCommands = [...navCommands, ...quickActions, ...customActions];
    const filteredCommands = filterPaletteCommands(allCommands, query, scope);
    const actionCount = quickActions.length + customActions.filter((c) => c.kind === "action").length;

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
                e.preventDefault();
                setIsOpen((prev) => {
                    if (!prev) {
                        setQuery("");
                        setSelectedIndex(0);
                        setScope("nav");
                    }
                    return !prev;
                });
            } else if (e.key === "Escape" && isOpen) {
                e.preventDefault();
                setIsOpen(false);
            }
        };

        const handleOpenEvent = () => {
            setQuery("");
            setSelectedIndex(0);
            setScope("nav");
            setIsOpen(true);
        };

        window.addEventListener("keydown", handleKeyDown);
        window.addEventListener("open-command-palette", handleOpenEvent);

        return () => {
            window.removeEventListener("keydown", handleKeyDown);
            window.removeEventListener("open-command-palette", handleOpenEvent);
        };
    }, [isOpen]);

    useEffect(() => {
        if (isOpen) {
            setTimeout(() => inputRef.current?.focus(), 50);
        }
    }, [isOpen]);

    const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setSelectedIndex((prev) => (prev < filteredCommands.length - 1 ? prev + 1 : 0));
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredCommands.length - 1));
        } else if (e.key === "Enter" && filteredCommands[selectedIndex]) {
            e.preventDefault();
            const chosen = filteredCommands[selectedIndex];
            setIsOpen(false);
            chosen.action();
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
            <div
                className="fixed inset-0 bg-modal-backdrop backdrop-blur-sm transition-opacity"
                onClick={() => setIsOpen(false)}
                aria-hidden="true"
            />

            <div
                className="relative w-full max-w-2xl bg-surface-container border border-surface-container-high rounded-2xl shadow-2xl overflow-hidden flex flex-col z-10 animate-in fade-in zoom-in-95 duration-150"
                role="dialog"
                aria-modal="true"
                aria-label="Paleta poleceń i wyszukiwarka"
            >
                <div className="flex items-center px-4 py-3.5 border-b border-surface-container-high/60 gap-3">
                    <Search className="w-5 h-5 text-primary shrink-0" />
                    <input
                        ref={inputRef}
                        type="text"
                        value={query}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setSelectedIndex(0);
                        }}
                        onKeyDown={handleInputKeyDown}
                        placeholder={scope === "nav" ? "Przejdź do modułu (np. kalendarz, cennik, transakcje)…" : "Moduł lub akcja (np. walk-in, grafik, cennik)…"}
                        aria-label="Szukaj w palecie poleceń"
                        className="flex-1 bg-transparent text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none"
                    />
                    <kbd className="hidden sm:inline-flex items-center gap-0.5 px-2 py-0.5 text-xs font-mono text-on-surface-variant bg-surface-container-high rounded border border-surface-container-highest">
                        ESC
                    </kbd>
                    <button
                        type="button"
                        onClick={() => setIsOpen(false)}
                        className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface cursor-pointer"
                        aria-label="Zamknij paletę poleceń"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {actionCount > 0 && (
                    <div className="flex items-center gap-2 px-4 py-2 border-b border-surface-container-high/60">
                        <div role="radiogroup" aria-label="Zakres palety" className="flex items-center gap-1 p-1 rounded-xl bg-surface-container-lowest border border-surface-container-high/60" data-testid="palette-scope">
                            {([
                                { id: "nav", label: "Nawigacja" },
                                { id: "all", label: "Wszystko z akcjami" },
                            ] as const).map((o) => (
                                <button
                                    key={o.id}
                                    type="button"
                                    role="radio"
                                    aria-checked={scope === o.id}
                                    onClick={() => {
                                        setScope(o.id);
                                        setSelectedIndex(0);
                                        inputRef.current?.focus();
                                    }}
                                    className={`min-h-11 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                        scope === o.id ? "bg-primary text-on-primary" : "text-on-surface-variant hover:text-on-surface"
                                    }`}
                                    data-testid={`palette-scope-${o.id}`}
                                >
                                    {o.id === "all" && <Zap className="w-3.5 h-3.5" aria-hidden />}
                                    {o.label}
                                </button>
                            ))}
                        </div>
                        {scope === "nav" && (
                            <span className="text-xs text-on-surface-variant hidden sm:inline">Szybkie akcje: walk-in, nowa wizyta, grafik</span>
                        )}
                    </div>
                )}

                <div className="max-h-[60vh] overflow-y-auto p-2 space-y-1">
                    {filteredCommands.length === 0 ? (
                        <div className="py-8 text-center text-xs text-on-surface-variant space-y-3">
                            <p>Nie znaleziono pasujących poleceń dla „{query}”.</p>
                            {scope === "nav" && filterPaletteCommands(allCommands, query, "all").length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setScope("all")}
                                    className="min-h-11 px-3 rounded-xl border border-primary/40 bg-primary/15 text-primary font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                    Pokaż szybkie akcje
                                </button>
                            )}
                        </div>
                    ) : (
                        filteredCommands.map((cmd, idx) => {
                            const isSelected = idx === selectedIndex;
                            return (
                                <button
                                    key={cmd.id}
                                    type="button"
                                    onClick={() => {
                                        setIsOpen(false);
                                        cmd.action();
                                    }}
                                    onMouseEnter={() => setSelectedIndex(idx)}
                                    className={`w-full flex items-center justify-between p-3 rounded-xl text-left transition-colors cursor-pointer ${
                                        isSelected
                                            ? "bg-primary/15 text-on-surface border border-primary/30 shadow-xs"
                                            : "hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface border border-transparent"
                                    }`}
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="p-2 rounded-lg bg-surface-container-high border border-surface-container-highest shrink-0">
                                            {cmd.icon}
                                        </div>
                                        <div className="min-w-0">
                                            <span
                                                className={`text-xs block truncate ${
                                                    isSelected ? "font-bold text-primary" : "font-semibold text-on-surface"
                                                }`}
                                            >
                                                {cmd.title}
                                            </span>
                                            {cmd.subtitle && (
                                                <span className="text-xs text-on-surface-variant truncate block">
                                                    {cmd.subtitle}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <StatusBadge tone={isSelected ? "primary" : "neutral"} hideDot className="shrink-0 ml-3">
                                        {cmd.category}
                                    </StatusBadge>
                                </button>
                            );
                        })
                    )}
                </div>

                <div className="px-4 py-2 border-t border-surface-container-high/40 bg-surface-container-lowest flex items-center justify-between text-xs text-on-surface-variant">
                    <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1">
                            <kbd className="px-1.5 py-0.5 rounded bg-surface-container-high font-mono">↑</kbd>
                            <kbd className="px-1.5 py-0.5 rounded bg-surface-container-high font-mono">↓</kbd>
                            Nawigacja
                        </span>
                        <span className="flex items-center gap-1">
                            <kbd className="px-1.5 py-0.5 rounded bg-surface-container-high font-mono">Enter</kbd>
                            Wybierz
                        </span>
                    </div>
                    <span className="font-label text-xs uppercase tracking-[0.2em] text-primary">{scope === "nav" ? "Nawigacja" : "Nawigacja i akcje"}</span>
                </div>
            </div>
        </div>
    );
}
