import { m } from '@church/i18n/messages';
import type { ReactNode } from 'react';
import type { Selection, SortDescriptor } from 'react-aria-components';
import type { TableProps as TablePrimitiveProps } from 'react-aria-components/Table';
import type {
  DataTableCellInput,
  DataTableColumn,
  DataTableItemInput,
  DataTableProps,
  DataTableSelectionBehavior,
  DataTableSelectionMode,
} from './data-table.types';
import { Pending } from '@/components/ui/pending';
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';

export type {
  DataTableCellInput,
  DataTableColumn,
  DataTableItemInput,
  DataTableProps,
} from './data-table.types';

const defaultLoadingContent = () => (
  <p
    className="text-muted-foreground text-sm"
    data-testid="data-table-loading-state"
  >
    {m.shell_table_loading()}
  </p>
);

const defaultEmptyContent = () => (
  <p
    className="text-muted-foreground text-sm"
    data-testid="data-table-empty-state"
  >
    {m.shell_table_empty()}
  </p>
);

/** Shared BL-023 table convention: owns the responsive desktop
 * table/mobile card composition, loading/empty states, and React Aria
 * selection passthrough over `ui/table.tsx`'s primitives. Consumers keep
 * their own columns, items, row identity, sorting, and domain actions —
 * this wrapper only removes the duplicated composition around them. */
export function DataTable<T extends object>({
  'aria-label': ariaLabel,
  columns,
  items,
  mobileItems = items,
  rowId,
  rowKey,
  dependencies = [],
  renderCell,
  renderMobileCard,
  rowActions,
  actionsColumnId = 'actions',
  rowSpansColumns,
  rowTestId,
  rowClassName,
  mobileListTestId = 'data-table-mobile-list',
  mobileListHeader,
  sortDescriptor,
  onSortChange,
  isLoading = false,
  loadingContent = defaultLoadingContent(),
  emptyContent = defaultEmptyContent(),
  selectionMode,
  selectionBehavior,
  disallowEmptySelection,
  selectedKeys,
  onSelectionChange,
  className,
}: DataTableProps<T>) {
  const isSelectable = selectionMode != null && selectionMode !== 'none';
  // The actions column always closes the row, whatever order the consumer passed.
  const orderedColumns = [
    ...columns.filter((column) => column.id !== actionsColumnId),
    ...columns.filter((column) => column.id === actionsColumnId),
  ];

  const columnIds = orderedColumns.map((column) => column.id).join('|');

  if (isLoading) {
    return (
      <Pending className={className} label={m.shell_table_loading()}>
        {loadingContent}
      </Pending>
    );
  }

  if (items.length === 0) {
    return <div className={className}>{emptyContent}</div>;
  }

  return (
    <div className={cn('space-y-3', className)}>
      <div
        className="space-y-3 md:hidden"
        role={isSelectable ? 'listbox' : 'list'}
        aria-label={ariaLabel}
        data-testid={mobileListTestId}
      >
        {mobileListHeader}
        {mobileItems.map((item) => {
          const id = rowId({ item });
          return (
            <div
              key={id}
              role={isSelectable ? undefined : 'listitem'}
              data-testid={rowTestId?.({ item })}
            >
              {renderMobileCard({ item })}
              {rowActions ? rowActions({ item }) : null}
            </div>
          );
        })}
      </div>

      <div className="hidden md:block">
        <Table
          aria-label={ariaLabel}
          sortDescriptor={sortDescriptor}
          onSortChange={onSortChange}
          selectionMode={selectionMode}
          selectionBehavior={selectionBehavior}
          disallowEmptySelection={disallowEmptySelection}
          selectedKeys={selectedKeys}
          onSelectionChange={onSelectionChange}
        >
          <TableHeader columns={orderedColumns}>
            {(column) => (
              <TableColumn
                isRowHeader={column.isRowHeader}
                allowsSorting={column.allowsSorting}
                className={
                  column.id === actionsColumnId ? 'text-end' : undefined
                }
              >
                {(column.hideName ?? column.id === actionsColumnId) ? (
                  <span className="sr-only">{column.name}</span>
                ) : (
                  column.name
                )}
              </TableColumn>
            )}
          </TableHeader>
          <TableBody
            items={items}
            // Rows render one cell per column: a changed column set must re-render every
            // cached row in the same pass, or react-aria finds a cell-count mismatch.
            dependencies={[columnIds, ...dependencies]}
          >
            {(item) => {
              const id = rowId({ item });
              const key = rowKey ? rowKey({ item }) : id;
              const spans = rowSpansColumns?.({ item }) ?? false;
              return (
                <TableRow
                  key={key}
                  id={id}
                  columns={spans ? orderedColumns.slice(0, 1) : orderedColumns}
                  data-testid={rowTestId?.({ item })}
                  className={rowClassName?.({ item })}
                >
                  {(column) => (
                    <TableCell
                      colSpan={spans ? columns.length : undefined}
                      // Marks the row's actions for the row-actions test guard (tests/setup).
                      data-row-actions-cell={
                        !spans && column.id === actionsColumnId ? '' : undefined
                      }
                      // Row actions always sit flush right, never centered or at the start.
                      className={
                        !spans && column.id === actionsColumnId
                          ? 'text-end *:justify-end'
                          : undefined
                      }
                    >
                      {rowActions && column.id === actionsColumnId
                        ? rowActions({ item })
                        : renderCell({ item, column })}
                    </TableCell>
                  )}
                </TableRow>
              );
            }}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
