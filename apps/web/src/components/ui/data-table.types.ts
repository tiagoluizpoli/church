import type { ReactNode } from 'react';
import type { Selection, SortDescriptor } from 'react-aria-components';
import type { TableProps as TablePrimitiveProps } from 'react-aria-components/Table';
import type { TableBody } from '@/components/ui/table';

export type DataTableSelectionMode = NonNullable<
  TablePrimitiveProps['selectionMode']
>;

export type DataTableSelectionBehavior = NonNullable<
  TablePrimitiveProps['selectionBehavior']
>;

export interface DataTableColumn {
  id: string;
  name: string;
  allowsSorting?: boolean;
  isRowHeader?: boolean;
  /** Keeps the name for screen readers only. Defaults to true for the
   * `actionsColumnId` column, whose buttons name themselves; pass `false` to
   * show it. */
  hideName?: boolean;
}

export interface DataTableItemInput<T> {
  item: T;
}

export interface DataTableCellInput<T> {
  item: T;
  column: DataTableColumn;
}

export interface DataTableProps<T extends object> {
  'aria-label': string;
  columns: DataTableColumn[];
  items: T[];
  /** Items rendered in the mobile card list. Defaults to `items`. A consumer
   * whose desktop rows include entries with no mobile card representation
   * (`renderMobileCard` returning `null` for them, e.g. expandable child
   * rows) passes a filtered subset here instead, so the mobile listbox
   * doesn't end up with empty placeholder entries for rows it can't render. */
  mobileItems?: T[];
  rowId: (input: DataTableItemInput<T>) => string;
  /** React reconciliation key for a desktop row (mobile cards key by `rowId`, so
   * they keep focus and state), separate from `rowId`. Defaults to
   * `rowId`'s return value. A consumer whose cells depend on interaction
   * state the underlying react-aria Collection doesn't automatically
   * re-render on (see `ui/table.tsx`'s `TableBody` comment) can fold that
   * state in here to force a fresh render, without also destabilizing
   * `rowId` — which react-aria uses as the row's DOM `id` and selection
   * key, and which callers may capture and re-query by. */
  rowKey?: (input: DataTableItemInput<T>) => string;
  /** Values the cells read besides their item (selection, stage, …). react-aria
   * re-renders cached rows only when these (or the columns) change. */
  dependencies?: readonly unknown[];
  renderCell: (input: DataTableCellInput<T>) => ReactNode;
  renderMobileCard: (input: DataTableItemInput<T>) => ReactNode;
  /** Rendered in the desktop actions column (when `columns` includes one
   * with id `actionsColumnId`) and appended under each mobile card, so
   * consumers write a row's actions once instead of duplicating them per
   * layout. */
  rowActions?: (input: DataTableItemInput<T>) => ReactNode;
  /** Column id that `rowActions` renders into on desktop. Defaults to
   * `'actions'`; ignored if `rowActions` is omitted. */
  actionsColumnId?: string;
  /** A desktop row that renders one cell spanning every column (e.g. an
   * expanded details row); `renderCell` is called once with the first column. */
  rowSpansColumns?: (input: DataTableItemInput<T>) => boolean;
  rowTestId?: (input: DataTableItemInput<T>) => string | undefined;
  /** Extra classes for a desktop row, e.g. to mark one that needs attention. */
  rowClassName?: (input: DataTableItemInput<T>) => string | undefined;
  /** `data-testid` of the mobile list container. Defaults to
   * `'data-table-mobile-list'`. */
  mobileListTestId?: string;
  /** Rendered inside the mobile list container, above the mapped cards —
   * e.g. a mobile-only "add" trigger that belongs to this list rather than
   * to any one row. */
  mobileListHeader?: ReactNode;
  sortDescriptor?: SortDescriptor;
  onSortChange?: (sortDescriptor: SortDescriptor) => void;
  isLoading?: boolean;
  loadingContent?: ReactNode;
  emptyContent?: ReactNode;
  selectionMode?: DataTableSelectionMode;
  selectionBehavior?: DataTableSelectionBehavior;
  disallowEmptySelection?: boolean;
  selectedKeys?: Selection;
  onSelectionChange?: (keys: Selection) => void;
  className?: string;
}
