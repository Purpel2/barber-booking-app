"use client";

import React from "react";
import type { DataGridColumn } from "./types";
import { EmptyState } from "@/app/admin/_kit/ui/EmptyState";
import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";

interface DataGridCardViewProps<TData extends { id: string }> {
  data: TData[];
  columns: DataGridColumn<TData>[];
  selectedIds: string[];
  onToggleSelectRow: (id: string) => void;
  rowActions?: (row: TData) => React.ReactNode;
  onRowClick?: (row: TData) => void;
  isLoading?: boolean;
  empty?: { title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode };
}

/**
 * Responsywny widok kart DataGrid dedykowany dla urządzeń mobilnych (ekrany < md).
 */
export function DataGridCardView<TData extends { id: string }>({
  data,
  columns,
  selectedIds,
  onToggleSelectRow,
  rowActions,
  onRowClick,
  isLoading,
  empty,
}: DataGridCardViewProps<TData>) {
  if (isLoading) {
    return (
      <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-32 bg-surface-container-high/40 rounded-xl animate-pulse border border-surface-container-high" />
        ))}
      </div>
    );
  }

  if (data.length === 0) {
    return <EmptyState title={empty?.title ?? "Brak rekordów do wyświetlenia."} description={empty?.description} action={empty?.action} />;
  }

  const selectedSet = new Set(selectedIds);

  return (
    <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
      {data.map((row) => {
        const isSelected = selectedSet.has(row.id);

        return (
          <div
            key={row.id}
            onClick={() => onRowClick?.(row)}
            className={`min-w-0 flex flex-col justify-between p-3.5 rounded-xl border transition-colors ${isSelected
                ? "bg-primary/10 border-primary/40"
                : "bg-surface-container border-surface-container-high hover:border-surface-container-highest"
              } ${onRowClick ? "cursor-pointer" : ""}`}
          >
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-surface-container-high">
              <div
                className="flex items-center gap-2.5 min-h-11 min-w-11"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSelectRow(row.id);
                }}
              >
                <Checkbox bare checked={isSelected} onChange={() => { }} aria-label={`Zaznacz rekord #${row.id.slice(-6)}`} className="ml-3" />
                <span className="text-xs text-on-surface-variant font-mono ui-allow-mono">#{row.id.slice(-6)}</span>
              </div>

              {rowActions && (
                <div
                  className="min-h-11 min-w-11 flex items-center justify-end"
                  onClick={(e) => e.stopPropagation()}
                >
                  {rowActions(row)}
                </div>
              )}
            </div>

            <div className="space-y-1.5 text-xs">
              {columns.map((col) => {
                const cellContent = col.cell
                  ? col.cell(row)
                  : col.accessorKey
                    ? String(row[col.accessorKey] ?? "-")
                    : "-";

                return (
                  <div key={col.id} className="flex items-start justify-between gap-2">
                    <span className="text-on-surface-variant font-medium shrink-0">{col.header}:</span>
                    <div className="min-w-0 flex-1 flex justify-end text-right font-medium text-on-surface break-words">{cellContent}</div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
