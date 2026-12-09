"use client";

import { SETTINGS_TABS, type SettingsSectionKey } from "./types";

interface SettingsSidebarProps {
    activeTab: SettingsSectionKey;
    onSelectTab: (tab: SettingsSectionKey) => void;
    dirtySections: Record<SettingsSectionKey, boolean>;
}

/** Lista sekcji ustawień (na telefonie poziome zakładki) z oznaczeniem niezapisanych zmian. */
export function SettingsSidebar({
    activeTab,
    onSelectTab,
    dirtySections,
}: SettingsSidebarProps) {
    return (
        <aside className="w-full lg:w-72 shrink-0">
            <div className="flex lg:hidden overflow-x-auto gap-2 pb-2 mb-4 scrollbar-none">
                {SETTINGS_TABS.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.key;
                    const isDirty = dirtySections[tab.key];

                    return (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => onSelectTab(tab.key)}
                            className={`min-h-11 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer flex items-center gap-2 border ${
                                isActive
                                    ? "bg-primary text-on-primary border-primary shadow-sm"
                                    : "bg-surface-container border-surface-container-high text-on-surface hover:border-primary/40"
                            }`}
                        >
                            <Icon className="w-4 h-4 shrink-0" />
                            <span>{tab.label}</span>
                            {isDirty && (
                                <span className="w-2 h-2 rounded-full bg-warning shrink-0 animate-pulse" />
                            )}
                        </button>
                    );
                })}
            </div>

            <nav className="hidden lg:flex flex-col gap-1.5 bg-surface-container p-2.5 rounded-2xl border border-surface-container-high shadow-xl sticky top-24">
                <div className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-on-surface-variant border-b border-surface-container-high/60 mb-1">
                    Sekcje Konfiguracyjne
                </div>

                {SETTINGS_TABS.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.key;
                    const isDirty = dirtySections[tab.key];

                    return (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => onSelectTab(tab.key)}
                            className={`w-full p-3 rounded-xl text-left transition-colors cursor-pointer flex items-start justify-between gap-3 border ${
                                isActive
                                    ? "bg-primary text-on-primary border-primary shadow-md font-bold"
                                    : "border-transparent text-on-surface hover:bg-surface-container-high/60 hover:text-on-surface"
                            }`}
                        >
                            <div className="flex items-start gap-3 min-w-0">
                                <Icon
                                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                                        isActive ? "text-background" : "text-primary"
                                    }`}
                                />
                                <div className="min-w-0">
                                    <div className="text-xs font-bold truncate">{tab.label}</div>
                                    <div
                                        className={`text-xs truncate mt-0.5 ${
                                            isActive
                                                ? "text-background/80"
                                                : "text-on-surface-variant"
                                        }`}
                                    >
                                        {tab.description}
                                    </div>
                                </div>
                            </div>

                            {isDirty && (
                                <span
                                    title="Sekcja zawiera niezapisane zmiany"
                                    className={`px-1.5 py-0.5 rounded text-xs font-bold shrink-0 ${
                                        isActive
                                            ? "bg-background text-primary"
                                            : "bg-warning-bg text-warning-fg border border-warning-border"
                                    }`}
                                >
                                    Edycja
                                </span>
                            )}
                        </button>
                    );
                })}
            </nav>
        </aside>
    );
}
