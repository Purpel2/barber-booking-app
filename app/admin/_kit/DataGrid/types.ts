import React from "react";

export type DataGridDensity = "compact" | "comfortable";

export type DataGridColumnPriority = "always" | "md" | "lg" | "xl" | "3xl" | "4xl";

export interface DataGridColumn<TData> {
  id: string;
  header: string;
  accessorKey?: keyof TData;
  cell?: (row: TData) => React.ReactNode;
  sortable?: boolean;
  hideByDefault?: boolean;
  priority?: DataGridColumnPriority;
  className?: string;
  headerClassName?: string;
  csvAccessor?: (row: TData) => string | number | boolean | null | undefined;
}

export interface DataGridBulkAction {
  id: string;
  label: string;
  icon?: React.ReactNode;
  variant?: "default" | "destructive" | "outline";
  requiresConfirmation?: boolean;
  action: (selectedIds: string[]) => Promise<void>;
}

export interface DataGridFilterChip {
  id: string;
  label: string;
  count?: number;
  active: boolean;
  icon?: React.ReactNode;
  onClick: () => void;
}

export interface DataGridProps<TData extends { id: string }> {
  data: TData[];
  columns: DataGridColumn<TData>[];
  totalCount: number;
  pageSize?: number;
  pageIndex?: number;
  isLoading?: boolean;
  searchPlaceholder?: string;
  bulkActions?: DataGridBulkAction[];
  rowActions?: (row: TData) => React.ReactNode;
  onRowClick?: (row: TData) => void;
  exportFilename?: string;
  disableExport?: boolean;
  title?: string;
  subtitle?: string;
  extraHeaderActions?: React.ReactNode;
  filterChips?: DataGridFilterChip[];
  extraToolbarActions?: React.ReactNode;
  manualPagination?: boolean;
  manualSorting?: boolean;
  manualSearch?: boolean;
  emptyStateMessage?: string;
  emptyStateDescription?: string;
  emptyStateAction?: React.ReactNode;
  onPageChange?: (newPage: number) => void;
  onPageSizeChange?: (newPageSize: number) => void;
  onSearchChange?: (newSearch: string) => void;
}
