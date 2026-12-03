"use client";

import { useState, useRef, useEffect } from "react";
import { SlidersHorizontal, Check } from "lucide-react";
import type { DataGridColumn } from "./types";

interface DataGridColumnToggleProps<TData> {
  columns: DataGridColumn<TData>[];
  visibleColumnIds: Set<string>;
  onToggleColumn: (columnId: string) => void;
  onResetColumns: () => void;
}

/**
 * Menu rozwijane umożliwiające dynamiczne włączanie i wyłączanie widoczności kolumn tabeli.
 */
export function DataGridColumnToggle<TData>({
  columns,
  visibleColumnIds,
  onToggleColumn,
  onResetColumns,
}: DataGridColumnToggleProps<TData>) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  return (
    <div className="relative inline-block text-left" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="min-h-11 flex items-center gap-1.5 px-3 text-xs font-medium text-on-surface-variant bg-surface-input hover:bg-surface-bright border border-surface-container-high rounded-lg transition-colors"
        title="Dostosuj widoczność kolumn"
      >
        <SlidersHorizontal className="w-3.5 h-3.5 text-on-surface-variant" />
        <span>Kolumny</span>
      </button>

      {isOpen && (
        <div className="absolute right-0 z-30 mt-1.5 w-56 rounded-xl bg-surface-container border border-surface-container-high shadow-xl py-1 text-xs text-on-surface">
          <div className="px-3 py-1.5 border-b border-surface-container-high flex items-center justify-between">
            <span className="font-semibold text-on-surface">Widoczność kolumn</span>
            <button
              type="button"
              onClick={onResetColumns}
              className="min-h-11 px-2 text-xs text-primary hover:text-primary-hover transition-colors font-medium cursor-pointer"
            >
              Resetuj
            </button>
          </div>

          <div className="max-h-60 overflow-y-auto py-1 divide-y divide-surface-container-high">
            {columns.map((col) => {
              const isVisible = visibleColumnIds.has(col.id);
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => onToggleColumn(col.id)}
                  className="w-full min-h-11 flex items-center justify-between px-3 text-left hover:bg-surface-bright transition-colors cursor-pointer"
                >
                  <span className="truncate pr-2">{col.header}</span>
                  <div
                    className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${isVisible
                        ? "bg-primary border-primary text-on-primary"
                        : "border-surface-container-high bg-transparent"
                      }`}
                  >
                    {isVisible && <Check className="w-3 h-3 stroke-3" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
