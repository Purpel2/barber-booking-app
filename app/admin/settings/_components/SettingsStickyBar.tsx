"use client";

import { useEffect } from "react";
import { Save, RotateCcw, AlertCircle } from "lucide-react";
import { SETTINGS_TABS, type SettingsSectionKey } from "./types";

interface SettingsStickyBarProps {
    activeTab: SettingsSectionKey;
    isDirty: boolean;
    isPending: boolean;
    onSaveSection: () => void;
    onDiscardChanges: () => void;
}

/** Pasek zapisu ustawień widoczny przy niezapisanych zmianach: „Zapisz” i „Odrzuć” dla bieżącej sekcji. */
export function SettingsStickyBar({
    activeTab,
    isDirty,
    isPending,
    onSaveSection,
    onDiscardChanges,
}: SettingsStickyBarProps) {
    const currentTabInfo = SETTINGS_TABS.find((t) => t.key === activeTab) || SETTINGS_TABS[0];

    useEffect(() => {
        function handleBeforeUnload(e: BeforeUnloadEvent) {
            if (isDirty) {
                e.preventDefault();
                e.returnValue = "";
            }
        }
        window.addEventListener("beforeunload", handleBeforeUnload);
        return () => window.removeEventListener("beforeunload", handleBeforeUnload);
    }, [isDirty]);

    if (!isDirty) return null;

    return (
        <div className="fixed bottom-0 inset-x-0 z-40 bg-surface-container/95 backdrop-blur-md border-t border-surface-container-high py-3.5 px-4 sm:px-8 shadow-2xl animate-in slide-in-from-bottom duration-200">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-warning-bg text-warning-fg">
                        <AlertCircle className="w-4 h-4 text-warning-fg" />
                    </div>
                    <div>
                        <div className="text-xs font-bold text-on-surface">
                            Masz niezapisane modyfikacje w sekcji:{" "}
                            <span className="text-primary">{currentTabInfo.label}</span>
                        </div>
                        <div className="text-xs text-on-surface-variant">
                            Zapis obejmie wyłącznie pola aktywnej sekcji konfiguracji.
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-2.5">
                    <button
                        type="button"
                        onClick={onDiscardChanges}
                        disabled={isPending}
                        className="min-h-11 px-4 py-2 rounded-xl bg-surface-container-high hover:bg-surface-container-highest border border-surface-container-high text-xs font-bold text-on-surface flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Odrzuć zmiany</span>
                    </button>

                    <button
                        type="button"
                        onClick={onSaveSection}
                        disabled={isPending}
                        className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-[color,background-color,border-color,transform,scale,translate] cursor-pointer shadow-lg shadow-primary/25 disabled:opacity-50 min-h-11"
                    >
                        <Save className="w-4 h-4" />
                        <span>{isPending ? "Zapisywanie..." : `Zapisz sekcję: ${currentTabInfo.label}`}</span>
                    </button>
                </div>
            </div>
        </div>
    );
}
