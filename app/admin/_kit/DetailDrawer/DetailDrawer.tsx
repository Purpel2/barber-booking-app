"use client";

import React, { useCallback } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Sheet } from "@/app/admin/_kit/ui/Sheet";

export interface DrawerTab {
  id: string;
  label: string;
  icon?: React.ReactNode;
  content: React.ReactNode;
}

export interface DetailDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  tabs: DrawerTab[];
  defaultTabId?: string;
  tabParamName?: string;
  footerActions?: React.ReactNode;
}

/**
 * Boczny panel szczegółów DetailDrawer z obsługą zakładek i synchronizacją w adresie URL.
 * Zbudowany na uniwersalnym komponencie Sheet ze wsparciem dużych ekranów 1440p+.
 */
export function DetailDrawer({
  isOpen,
  onClose,
  title,
  subtitle,
  tabs,
  defaultTabId,
  tabParamName = "tab",
  footerActions,
}: DetailDrawerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const activeTabId =
    searchParams.get(tabParamName) || defaultTabId || tabs[0]?.id || "";

  const handleTabChange = useCallback(
    (tabId: string) => {
      const current = new URLSearchParams(Array.from(searchParams.entries()));
      current.set(tabParamName, tabId);
      router.push(`${pathname}?${current.toString()}`);
    },
    [router, pathname, searchParams, tabParamName]
  );

  const currentTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  const headerTabs = tabs.length > 1 && (
    <div className="flex border-b border-surface-container-high bg-surface-input px-6 overflow-x-auto text-xs font-medium">
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => handleTabChange(tab.id)}
            className={`min-h-11 flex items-center gap-2 py-3 px-3 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              isActive
                ? "border-primary text-primary font-semibold"
                : "border-transparent text-on-surface-variant hover:text-on-surface"
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      side="right"
      size="workspace"
      title={title}
      subtitle={subtitle}
      footer={footerActions}
      bodyClassName="p-0"
    >
      {headerTabs}
      <div className="p-6 space-y-4">
        {currentTab?.content}
      </div>
    </Sheet>
  );
}
