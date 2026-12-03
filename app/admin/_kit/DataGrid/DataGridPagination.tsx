"use client";

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

interface DataGridPaginationProps {
  pageIndex: number;
  pageSize: number;
  totalCount: number;
  onPageChange: (newPage: number) => void;
  onPageSizeChange: (newPageSize: number) => void;
}

/**
 * Paginator serwerowy DataGrid z wyborem rozmiaru strony i nawigacją po stronach.
 */
export function DataGridPagination({
  pageIndex,
  pageSize,
  totalCount,
  onPageChange,
  onPageSizeChange,
}: DataGridPaginationProps) {
  const totalPages = Math.ceil(totalCount / pageSize) || 1;
  const startItem = totalCount === 0 ? 0 : (pageIndex - 1) * pageSize + 1;
  const endItem = Math.min(pageIndex * pageSize, totalCount);

  return (
    <div className="flex flex-col sm:flex-row flex-wrap items-center justify-between gap-3 px-4 py-3 bg-surface-container border-t border-surface-container-high text-xs text-on-surface-variant">
      <div className="flex items-center gap-2">
        <span>
          Wyświetlono <strong className="text-on-surface font-semibold">{startItem}–{endItem}</strong> z{" "}
          <strong className="text-on-surface font-semibold">{totalCount}</strong> rekordów
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <div className="flex items-center gap-1.5">
          <label htmlFor="data-grid-page-size" className="text-on-surface-variant hidden sm:inline">
            Wierszy:
          </label>
          <select
            id="data-grid-page-size"
            value={pageSize}
            onChange={(e) => {
              onPageSizeChange(Number(e.target.value));
              onPageChange(1);
            }}
            className="min-h-11 bg-surface-input border border-surface-container-high rounded-xl px-2 text-on-surface text-xs focus:outline-none focus:border-primary transition-colors"
          >
            {[10, 25, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </div>

        <span className="text-on-surface-variant">
          Strona <strong className="text-on-surface">{pageIndex}</strong> z {totalPages}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPageChange(1)}
            disabled={pageIndex <= 1}
            title="Pierwsza strona"
            aria-label="Pierwsza strona"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl bg-surface-input border border-surface-container-high hover:bg-surface-bright disabled:opacity-40 disabled:hover:bg-surface-input disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronsLeft className="w-4 h-4 text-on-surface" />
          </button>
          <button
            type="button"
            onClick={() => onPageChange(pageIndex - 1)}
            disabled={pageIndex <= 1}
            title="Poprzednia strona"
            aria-label="Poprzednia strona"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl bg-surface-input border border-surface-container-high hover:bg-surface-bright disabled:opacity-40 disabled:hover:bg-surface-input disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 text-on-surface" />
          </button>
          <button
            type="button"
            onClick={() => onPageChange(pageIndex + 1)}
            disabled={pageIndex >= totalPages}
            title="Następna strona"
            aria-label="Następna strona"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl bg-surface-input border border-surface-container-high hover:bg-surface-bright disabled:opacity-40 disabled:hover:bg-surface-input disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4 text-on-surface" />
          </button>
          <button
            type="button"
            onClick={() => onPageChange(totalPages)}
            disabled={pageIndex >= totalPages}
            title="Ostatnia strona"
            aria-label="Ostatnia strona"
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl bg-surface-input border border-surface-container-high hover:bg-surface-bright disabled:opacity-40 disabled:hover:bg-surface-input disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronsRight className="w-4 h-4 text-on-surface" />
          </button>
        </div>
      </div>
    </div>
  );
}
