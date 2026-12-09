"use client";

import React, { useState, useEffect } from "react";
import { Search, X, Download, LayoutList, AlignJustify } from "lucide-react";
import type { DataGridBulkAction, DataGridColumn, DataGridDensity, DataGridFilterChip } from "./types";
import { DataGridColumnToggle } from "./DataGridColumnToggle";

interface DataGridToolbarProps<TData> {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  searchPlaceholder?: string;
  density: DataGridDensity;
  onToggleDensity: () => void;
  columns: DataGridColumn<TData>[];
  visibleColumnIds: Set<string>;
  onToggleColumn: (colId: string) => void;
  onResetColumns: () => void;
  selectedIds: string[];
  onClearSelection: () => void;
  bulkActions?: DataGridBulkAction[];
  onExportCsv?: () => void;
  extraActions?: React.ReactNode;
  filterChips?: DataGridFilterChip[];
}

/**
 * Pasek narzędziowy tabeli DataGrid z wyszukiwaniem debounced, kontrolą gęstości,
 * kolumnami, eksportem CSV oraz akcjami masowymi.
 */
export function DataGridToolbar<TData>({
  searchQuery,
  onSearchChange,
  searchPlaceholder = "Szukaj...",
  density,
  onToggleDensity,
  columns,
  visibleColumnIds,
  onToggleColumn,
  onResetColumns,
  selectedIds,
  onClearSelection,
  bulkActions = [],
  onExportCsv,
  extraActions,
  filterChips,
}: DataGridToolbarProps<TData>) {
  const [localSearch, setLocalSearch] = useState(searchQuery);

  useEffect(() => {
    const handler = setTimeout(() => {
      if (localSearch !== searchQuery) {
        onSearchChange(localSearch);
      }
    }, 300);

    return () => {
      clearTimeout(handler);
    };
  }, [localSearch, searchQuery, onSearchChange]);

  const hasSelection = selectedIds.length > 0;

  return (
    <div className="flex flex-col gap-3 p-4 bg-surface-container border-b border-surface-container-high">
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-0 sm:max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-on-surface-variant pointer-events-none" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full min-h-11 bg-surface-input border border-surface-container-high rounded-xl pl-9 pr-11 text-xs text-on-surface placeholder:text-on-surface-variant/40 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
          />
          {localSearch && (
            <button
              type="button"
              onClick={() => {
                setLocalSearch("");
                onSearchChange("");
              }}
              className="absolute right-0 top-1/2 -translate-y-1/2 min-h-11 min-w-11 inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface cursor-pointer"
              aria-label="Wyczyść wyszukiwanie"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto flex-wrap">
          {extraActions}

          <button
            type="button"
            onClick={onToggleDensity}
            className="min-h-11 flex items-center gap-1.5 px-3 text-xs font-medium text-on-surface-variant bg-surface-input hover:bg-surface-bright border border-surface-container-high rounded-xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            title={`Zmień gęstość wierszy (aktualnie: ${density === "compact" ? "Kompaktowa" : "Komfortowa"})`}
          >
            {density === "compact" ? (
              <AlignJustify className="w-3.5 h-3.5 text-on-surface-variant" />
            ) : (
              <LayoutList className="w-3.5 h-3.5 text-on-surface-variant" />
            )}
            <span className="hidden md:inline">
              {density === "compact" ? "Kompakt" : "Komfort"}
            </span>
          </button>

          <DataGridColumnToggle
            columns={columns}
            visibleColumnIds={visibleColumnIds}
            onToggleColumn={onToggleColumn}
            onResetColumns={onResetColumns}
          />

          {onExportCsv && (
            <button
              type="button"
              onClick={onExportCsv}
              className="min-h-11 flex items-center gap-1.5 px-3 text-xs font-medium text-on-surface-variant bg-surface-input hover:bg-surface-bright border border-surface-container-high rounded-xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              title="Eksportuj do CSV"
            >
              <Download className="w-3.5 h-3.5 text-on-surface-variant" />
              <span>Eksport CSV</span>
            </button>
          )}
        </div>
      </div>

      {filterChips && filterChips.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 custom-scrollbar">
          {filterChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={chip.onClick}
              className={`min-h-11 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                chip.active
                  ? "bg-primary text-on-primary shadow-xs font-bold"
                  : "bg-surface-input hover:bg-surface-bright text-on-surface-variant hover:text-on-surface border border-surface-container-high"
              }`}
            >
              {chip.icon}
              <span>{chip.label}</span>
              {chip.count !== undefined && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-xs font-bold ${
                    chip.active
                      ? "bg-background/20 text-background"
                      : "bg-surface-container-high text-on-surface-variant"
                  }`}
                >
                  {chip.count}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {hasSelection && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 bg-primary/10 border border-primary/30 rounded-xl text-xs animate-fadeIn">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-primary">
              Zaznaczono: {selectedIds.length} {selectedIds.length === 1 ? "rekord" : "rekordów"}
            </span>
            <button
              type="button"
              onClick={onClearSelection}
              className="min-h-11 px-2 text-on-surface-variant hover:text-on-surface underline transition-colors cursor-pointer"
            >
              Odznacz wszystkie
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {bulkActions.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() => action.action(selectedIds)}
                className={`min-h-11 flex items-center gap-1.5 px-3 font-medium rounded-xl transition-colors cursor-pointer ${
                  action.variant === "destructive"
                    ? "bg-danger-bg text-danger-fg border border-danger-border hover:bg-danger/20"
                    : "bg-primary text-on-primary font-semibold hover:bg-primary-hover"
                }`}
              >
                {action.icon}
                <span>{action.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
