"use client";

import { useState, useMemo, useCallback } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import type { DataGridProps, DataGridDensity, DataGridColumnPriority } from "./types";
import { DataGridToolbar } from "./DataGridToolbar";
import { DataGridPagination } from "./DataGridPagination";
import { DataGridCardView } from "./DataGridCardView";
import { EmptyState } from "@/app/admin/_kit/ui/EmptyState";
import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { generateCsvString, downloadCsvFile, type CsvColumn } from "@/lib/admin/csv-exporter";
import { useViewerCan } from "@/app/admin/_components/AdminViewerProvider";
import { authorizeDataExportAction } from "@/app/admin/_actions/export-actions";
import { notify } from "@/lib/ui/notify";

function getColumnPriorityClass(priority?: DataGridColumnPriority): string {
  switch (priority) {
    case "md":
      return "hidden md:table-cell";
    case "lg":
      return "hidden lg:table-cell";
    case "xl":
      return "hidden xl:table-cell";
    case "3xl":
      return "hidden 3xl:table-cell";
    case "4xl":
      return "hidden 4xl:table-cell";
    default:
      return "";
  }
}

/**
 * Główny komponent tabeli danych DataGrid panelu administratora Fresh Cut.
 * Obsługuje serwerową i hybrydową paginację, sortowanie, stan w URL, widoczność kolumn,
 * akcje masowe, eksport CSV oraz responsywny widok kart na smartfonie.
 */
export function DataGrid<TData extends { id: string }>({
  data,
  columns,
  totalCount,
  pageSize = 25,
  pageIndex = 1,
  isLoading = false,
  searchPlaceholder,
  bulkActions,
  rowActions,
  onRowClick,
  exportFilename = "eksport-danych",
  disableExport = false,
  title,
  subtitle,
  extraHeaderActions,
  filterChips,
  extraToolbarActions,
  manualPagination = false,
  manualSorting = false,
  manualSearch = false,
  emptyStateMessage = "Brak rekordów spełniających podane kryteria.",
  emptyStateDescription = "Spróbuj zmienić parametry wyszukiwania lub zresetować filtry.",
  emptyStateAction,
  onPageChange,
  onPageSizeChange,
  onSearchChange,
}: DataGridProps<TData>) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentSortBy = searchParams.get("sortBy") || "";
  const currentSortDir = (searchParams.get("sortDirection") as "asc" | "desc") || "asc";
  const currentSearch = searchParams.get("search") || "";
  const pageParam = searchParams.get("page");
  const pageSizeParam = searchParams.get("pageSize");

  const effectivePageIndex = pageParam ? Math.max(1, parseInt(pageParam, 10)) : pageIndex;
  const effectivePageSize = pageSizeParam ? Math.max(1, parseInt(pageSizeParam, 10)) : pageSize;

  const updateUrlParam = useCallback(
    (updates: Record<string, string | null>) => {
      const current = new URLSearchParams(Array.from(searchParams.entries()));

      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === "") {
          current.delete(key);
        } else {
          current.set(key, value);
        }
      }

      router.push(`${pathname}?${current.toString()}`);
    },
    [router, pathname, searchParams]
  );

  const defaultVisibleColumnIds = useMemo(() => {
    return new Set(columns.filter((c) => !c.hideByDefault).map((c) => c.id));
  }, [columns]);

  const [visibleColumnIds, setVisibleColumnIds] = useState<Set<string>>(defaultVisibleColumnIds);

  const handleToggleColumn = useCallback((colId: string) => {
    setVisibleColumnIds((prev) => {
      const next = new Set(prev);
      if (next.has(colId)) {
        if (next.size > 1) {
          next.delete(colId);
        }
      } else {
        next.add(colId);
      }
      return next;
    });
  }, []);

  const handleResetColumns = useCallback(() => {
    setVisibleColumnIds(defaultVisibleColumnIds);
  }, [defaultVisibleColumnIds]);

  const activeColumns = useMemo(() => {
    return columns.filter((c) => visibleColumnIds.has(c.id));
  }, [columns, visibleColumnIds]);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const handleToggleSelectAll = useCallback(() => {
    if (selectedIds.length === data.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(data.map((r) => r.id));
    }
  }, [data, selectedIds.length]);

  const handleToggleSelectRow = useCallback((id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((i) => i !== id);
      } else {
        return [...prev, id];
      }
    });
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedIds([]);
  }, []);

  const [density, setDensity] = useState<DataGridDensity>("comfortable");
  const handleToggleDensity = useCallback(() => {
    setDensity((prev) => (prev === "compact" ? "comfortable" : "compact"));
  }, []);

  const handleSortClick = useCallback(
    (colId: string) => {
      if (currentSortBy === colId) {
        if (currentSortDir === "asc") {
          updateUrlParam({ sortBy: colId, sortDirection: "desc" });
        } else {
          updateUrlParam({ sortBy: null, sortDirection: null });
        }
      } else {
        updateUrlParam({ sortBy: colId, sortDirection: "asc" });
      }
    },
    [currentSortBy, currentSortDir, updateUrlParam]
  );

  const processedData = useMemo(() => {
    let result = data;

    if (!manualSearch && currentSearch.trim()) {
      const term = currentSearch.toLowerCase();
      result = result.filter((row) => {
        return columns.some((col) => {
          if (col.accessorKey) {
            const val = row[col.accessorKey];
            if (val !== null && val !== undefined) {
              return String(val).toLowerCase().includes(term);
            }
          }
          return false;
        });
      });
    }

    if (!manualSorting && currentSortBy) {
      const col = columns.find((c) => c.id === currentSortBy);
      if (col) {
        result = [...result].sort((a, b) => {
          const aVal = col.accessorKey ? a[col.accessorKey] : (a as Record<string, unknown>)[currentSortBy];
          const bVal = col.accessorKey ? b[col.accessorKey] : (b as Record<string, unknown>)[currentSortBy];
          if (aVal === bVal) return 0;
          if (aVal === null || aVal === undefined) return 1;
          if (bVal === null || bVal === undefined) return -1;
          if (typeof aVal === "number" && typeof bVal === "number") {
            return currentSortDir === "desc" ? bVal - aVal : aVal - bVal;
          }
          const aStr = String(aVal).toLowerCase();
          const bStr = String(bVal).toLowerCase();
          return currentSortDir === "desc" ? bStr.localeCompare(aStr, "pl") : aStr.localeCompare(bStr, "pl");
        });
      }
    }

    return result;
  }, [data, columns, currentSearch, currentSortBy, currentSortDir, manualSearch, manualSorting]);

  const paginatedData = useMemo(() => {
    if (!manualPagination && processedData.length > effectivePageSize) {
      const start = (effectivePageIndex - 1) * effectivePageSize;
      return processedData.slice(start, start + effectivePageSize);
    }
    return processedData;
  }, [processedData, manualPagination, effectivePageIndex, effectivePageSize]);

  const effectiveTotalCount = manualPagination ? totalCount : processedData.length;

  const handleExportCsv = useCallback(() => {
    const csvColumns: CsvColumn<TData>[] = activeColumns.map((col) => ({
      header: col.header,
      accessor: (row: TData) => {
        if (col.csvAccessor) {
          return col.csvAccessor(row);
        }
        if (col.accessorKey) {
          return row[col.accessorKey] as string | number | boolean | null | undefined;
        }
        return "";
      },
    }));

    const csvContent = generateCsvString(processedData, csvColumns);
    void authorizeDataExportAction({ filename: exportFilename, rowCount: processedData.length }).then((res) => {
      if (!res.ok) {
        notify.error(res.error ?? "Brak uprawnienia do eksportu.");
        return;
      }
      downloadCsvFile(csvContent, exportFilename);
    });
  }, [processedData, activeColumns, exportFilename]);
  const canExport = useViewerCan("EXPORT_DATA");

  return (
    <div className="flex flex-col w-full bg-surface-container border border-surface-container-high rounded-2xl overflow-hidden shadow-xl">
      {(title || subtitle) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 border-b border-surface-container-high">
          <div>
            {title && <h2 className="text-lg font-bold text-on-surface tracking-tight">{title}</h2>}
            {subtitle && <p className="text-xs text-on-surface-variant mt-0.5">{subtitle}</p>}
          </div>
          {extraHeaderActions && <div className="flex items-center gap-2">{extraHeaderActions}</div>}
        </div>
      )}

      <DataGridToolbar
        searchQuery={currentSearch}
        onSearchChange={(search) => {
          onSearchChange?.(search);
          updateUrlParam({ search: search || null, page: "1" });
        }}
        searchPlaceholder={searchPlaceholder}
        density={density}
        onToggleDensity={handleToggleDensity}
        columns={columns}
        visibleColumnIds={visibleColumnIds}
        onToggleColumn={handleToggleColumn}
        onResetColumns={handleResetColumns}
        selectedIds={selectedIds}
        onClearSelection={handleClearSelection}
        bulkActions={bulkActions}
        onExportCsv={canExport && !disableExport ? handleExportCsv : undefined}
        extraActions={extraToolbarActions}
        filterChips={filterChips}
      />

      <div className="block md:hidden">
        <DataGridCardView
          data={paginatedData}
          columns={activeColumns}
          selectedIds={selectedIds}
          onToggleSelectRow={handleToggleSelectRow}
          rowActions={rowActions}
          onRowClick={onRowClick}
          isLoading={isLoading}
          empty={{ title: emptyStateMessage, description: emptyStateDescription, action: emptyStateAction }}
        />
      </div>

      <div className="hidden md:block overflow-x-auto custom-scrollbar">
        <table className="w-full text-left text-xs 3xl:text-sm text-on-surface border-collapse">
          <thead className="bg-surface-container-low border-b border-surface-container-high text-on-surface-variant uppercase text-xs 3xl:text-sm tracking-wider select-none font-semibold">
            <tr>
              <th className="w-12 px-1 py-0 text-center">
                <Checkbox
                  checked={paginatedData.length > 0 && selectedIds.length === paginatedData.length}
                  indeterminate={selectedIds.length > 0 && selectedIds.length < paginatedData.length}
                  onChange={handleToggleSelectAll}
                  aria-label="Zaznacz wszystkie rekordy"
                />
              </th>

              {activeColumns.map((col) => {
                const isSorted = currentSortBy === col.id;
                const priorityClass = getColumnPriorityClass(col.priority);

                return (
                  <th
                    key={col.id}
                    className={`px-3 py-3 3xl:px-4 3xl:py-4 ${priorityClass} ${col.headerClassName || ""} ${
                      col.sortable ? "cursor-pointer hover:text-on-surface transition-colors" : ""
                    }`}
                    onClick={() => col.sortable && handleSortClick(col.id)}
                  >
                    <div className="flex items-center gap-1.5">
                      <span>{col.header}</span>
                      {col.sortable && (
                        <span className="text-on-surface-variant">
                          {isSorted ? (
                            currentSortDir === "asc" ? (
                              <ArrowUp className="w-3.5 h-3.5 text-primary" />
                            ) : (
                              <ArrowDown className="w-3.5 h-3.5 text-primary" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3.5 h-3.5 opacity-40 hover:opacity-100" />
                          )}
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}

              {rowActions && <th className="w-16 px-4 py-3 text-right">Akcje</th>}
            </tr>
          </thead>

          <tbody className="divide-y divide-surface-container-high">
            {isLoading ? (
              Array.from({ length: 5 }).map((_, idx) => (
                <tr key={idx} className="animate-pulse">
                  <td className="px-4 py-3 text-center">
                    <div className="w-4 h-4 bg-surface-container-high rounded mx-auto" />
                  </td>
                  {activeColumns.map((col) => (
                    <td
                      key={col.id}
                      className={`px-4 py-3 ${getColumnPriorityClass(col.priority)}`}
                    >
                      <div className="h-4 bg-surface-container-high/60 rounded w-3/4" />
                    </td>
                  ))}
                  {rowActions && (
                    <td className="px-4 py-3 text-right">
                      <div className="h-4 bg-surface-container-high/60 rounded w-8 ml-auto" />
                    </td>
                  )}
                </tr>
              ))
            ) : paginatedData.length === 0 ? (
              <tr>
                <td
                  colSpan={activeColumns.length + (rowActions ? 2 : 1)}
                  className="p-0"
                >
                  <EmptyState title={emptyStateMessage} description={emptyStateDescription} action={emptyStateAction} />
                </td>
              </tr>
            ) : (
              paginatedData.map((row) => {
                const isSelected = selectedIds.includes(row.id);
                const pyClass = density === "compact" ? "py-2 3xl:py-2.5" : "py-3.5 3xl:py-4.5";

                return (
                  <tr
                    key={row.id}
                    onClick={() => onRowClick?.(row)}
                    className={`hover:bg-surface-bright transition-colors ${
                      isSelected ? "bg-primary/10 hover:bg-primary/15" : ""
                    } ${onRowClick ? "cursor-pointer" : ""}`}
                  >
                    <td
                      className="px-1 py-0 text-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Checkbox
                        checked={isSelected}
                        onChange={() => handleToggleSelectRow(row.id)}
                        aria-label={`Zaznacz wiersz ${row.id}`}
                      />
                    </td>

                    {activeColumns.map((col) => {
                      const content = col.cell
                        ? col.cell(row)
                        : col.accessorKey
                        ? String(row[col.accessorKey] ?? "-")
                        : "-";
                      const priorityClass = getColumnPriorityClass(col.priority);

                      return (
                        <td
                          key={col.id}
                          className={`px-3 3xl:px-4 ${pyClass} ${priorityClass} ${col.className || ""}`}
                        >
                          {content}
                        </td>
                      );
                    })}

                    {rowActions && (
                      <td
                        className={`px-3 3xl:px-4 ${pyClass} text-right`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {rowActions(row)}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <DataGridPagination
        pageIndex={effectivePageIndex}
        pageSize={effectivePageSize}
        totalCount={effectiveTotalCount}
        onPageChange={(p) => {
          onPageChange?.(p);
          updateUrlParam({ page: String(p) });
        }}
        onPageSizeChange={(s) => {
          onPageSizeChange?.(s);
          updateUrlParam({ pageSize: String(s), page: "1" });
        }}
      />
    </div>
  );
}
