import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import type { Selection, SortDescriptor } from 'react-aria-components';
import { describe, expect, it, vi } from 'vitest';
import {
  DataTable,
  type DataTableCellInput,
  type DataTableColumn,
  type DataTableItemInput,
} from '@/components/ui/data-table';
import { PENDING_DELAY_MS } from '@/components/ui/pending';
import { rowActionsViolations } from '@/tests/setup/row-actions-standard';

interface Row {
  id: string;
  name: string;
  count: number;
}

const ROWS: Row[] = [
  { id: 'row-1', name: 'Alpha', count: 2 },
  { id: 'row-2', name: 'Beta', count: 5 },
];

const COLUMNS: DataTableColumn[] = [
  { id: 'name', name: 'Name', allowsSorting: true, isRowHeader: true },
  { id: 'count', name: 'Count', allowsSorting: true },
  { id: 'actions', name: 'Actions' },
];

function renderCell({ item, column }: DataTableCellInput<Row>) {
  if (column.id === 'name') return item.name;
  if (column.id === 'count') return item.count;
  return null;
}

function renderMobileCard({ item }: DataTableItemInput<Row>) {
  return <div data-testid={`mobile-card-${item.id}`}>{item.name}</div>;
}

describe('DataTable', () => {
  it('renders both the desktop table and mobile card list for the same items', () => {
    render(
      <DataTable
        aria-label="Rows"
        columns={COLUMNS}
        items={ROWS}
        rowId={({ item }) => item.id}
        renderCell={renderCell}
        renderMobileCard={renderMobileCard}
      />,
    );

    const table = screen.getByRole('grid', { name: 'Rows' });
    expect(within(table).getAllByRole('row')).toHaveLength(3); // header + 2 rows
    expect(table).toHaveTextContent('Alpha');
    expect(table).toHaveTextContent('Beta');

    expect(screen.getByTestId('mobile-card-row-1')).toHaveTextContent('Alpha');
    expect(screen.getByTestId('mobile-card-row-2')).toHaveTextContent('Beta');
  });

  it('exposes ordinary mobile records as a labelled list', () => {
    render(
      <DataTable
        aria-label="Rows"
        columns={COLUMNS}
        items={ROWS}
        rowId={({ item }) => item.id}
        renderCell={renderCell}
        renderMobileCard={renderMobileCard}
      />,
    );

    const list = screen.getByRole('list', { name: 'Rows' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  });

  it('keeps ordinary list semantics when selection is explicitly disabled', () => {
    render(
      <DataTable
        aria-label="Rows"
        columns={COLUMNS}
        items={ROWS}
        rowId={({ item }) => item.id}
        renderCell={renderCell}
        renderMobileCard={renderMobileCard}
        selectionMode="none"
      />,
    );
    expect(screen.getByRole('list', { name: 'Rows' })).toBeInTheDocument();
  });

  it('keeps the actions column title for screen readers only, unless a column opts in', () => {
    render(
      <DataTable
        aria-label="Rows"
        columns={[
          ...COLUMNS.slice(0, 2),
          { id: 'actions', name: 'Actions' },
          { id: 'notes', name: 'Notes', hideName: true },
        ]}
        items={ROWS}
        rowId={({ item }) => item.id}
        renderCell={renderCell}
        renderMobileCard={renderMobileCard}
      />,
    );

    const table = screen.getByRole('grid', { name: 'Rows' });
    const header = (name: string) =>
      within(table).getByRole('columnheader', { name });
    expect(within(header('Actions')).getByText('Actions')).toHaveClass(
      'sr-only',
    );
    expect(within(header('Notes')).getByText('Notes')).toHaveClass('sr-only');
    expect(
      within(header('Name')).queryByText('Name', { selector: '.sr-only' }),
    ).toBeNull();
  });

  it('renders row actions in the desktop actions column and appended under each mobile card', () => {
    const rowActions = vi.fn(({ item }: DataTableItemInput<Row>) => (
      <button
        type="button"
        aria-label={`Act on ${item.name}`}
        data-testid={`action-${item.id}`}
      />
    ));

    render(
      <DataTable
        aria-label="Rows"
        columns={COLUMNS}
        items={ROWS}
        rowId={({ item }) => item.id}
        renderCell={renderCell}
        renderMobileCard={renderMobileCard}
        rowActions={rowActions}
      />,
    );

    // One instance in the desktop table's actions cell, one under the
    // mobile card — both rendered regardless of viewport (jsdom doesn't
    // apply the `md:hidden`/`hidden md:block` layout classes). The mobile
    // list renders before the desktop table in DOM order.
    expect(screen.getAllByTestId('action-row-1')).toHaveLength(2);
    const mobileCard = screen.getByTestId('mobile-card-row-1');
    expect(mobileCard.parentElement).toContainElement(
      screen.getAllByTestId('action-row-1')[0] as HTMLElement,
    );
  });

  it('renders mobileItems in the mobile list when it differs from the desktop items', () => {
    render(
      <DataTable
        aria-label="Rows"
        columns={COLUMNS}
        items={ROWS}
        mobileItems={[ROWS[0] as Row]}
        rowId={({ item }) => item.id}
        renderCell={renderCell}
        renderMobileCard={renderMobileCard}
      />,
    );

    const table = screen.getByRole('grid', { name: 'Rows' });
    expect(within(table).getAllByRole('row')).toHaveLength(3); // header + 2 rows

    expect(screen.getByTestId('mobile-card-row-1')).toHaveTextContent('Alpha');
    expect(screen.queryByTestId('mobile-card-row-2')).not.toBeInTheDocument();
  });

  it('shows the loading state instead of any table or card content', () => {
    vi.useFakeTimers();
    render(
      <DataTable
        aria-label="Rows"
        columns={COLUMNS}
        items={ROWS}
        rowId={({ item }) => item.id}
        renderCell={renderCell}
        renderMobileCard={renderMobileCard}
        isLoading
      />,
    );
    act(() => {
      vi.advanceTimersByTime(PENDING_DELAY_MS);
    });
    vi.useRealTimers();

    expect(screen.getByTestId('data-table-loading-state')).toBeInTheDocument();
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();
    expect(screen.queryByTestId('mobile-card-row-1')).not.toBeInTheDocument();
  });

  it('shows the empty state when there are no items, not the table', () => {
    render(
      <DataTable
        aria-label="Rows"
        columns={COLUMNS}
        items={[]}
        rowId={({ item }) => item.id}
        renderCell={renderCell}
        renderMobileCard={renderMobileCard}
      />,
    );

    expect(screen.getByTestId('data-table-empty-state')).toBeInTheDocument();
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();
  });

  it('supports a custom loading and empty content', async () => {
    const { rerender } = render(
      <DataTable
        aria-label="Rows"
        columns={COLUMNS}
        items={ROWS}
        rowId={({ item }) => item.id}
        renderCell={renderCell}
        renderMobileCard={renderMobileCard}
        isLoading
        loadingContent={<p data-testid="custom-loading">Fetching…</p>}
      />,
    );
    expect(await screen.findByTestId('custom-loading')).toBeInTheDocument();

    rerender(
      <DataTable
        aria-label="Rows"
        columns={COLUMNS}
        items={[]}
        rowId={({ item }) => item.id}
        renderCell={renderCell}
        renderMobileCard={renderMobileCard}
        emptyContent={<p data-testid="custom-empty">Nothing here</p>}
      />,
    );
    expect(screen.getByTestId('custom-empty')).toBeInTheDocument();
  });

  it('sorts via the column header when sortDescriptor/onSortChange are wired by the consumer', async () => {
    const user = userEvent.setup();

    function Sortable() {
      const [sortDescriptor, setSortDescriptor] = useState<SortDescriptor>({
        column: 'name',
        direction: 'ascending',
      });
      const sorted = [...ROWS].sort((left, right) => {
        const direction = sortDescriptor.direction === 'descending' ? -1 : 1;
        return left.name.localeCompare(right.name) * direction;
      });
      return (
        <DataTable
          aria-label="Rows"
          columns={COLUMNS}
          items={sorted}
          rowId={({ item }) => item.id}
          renderCell={renderCell}
          renderMobileCard={renderMobileCard}
          sortDescriptor={sortDescriptor}
          onSortChange={setSortDescriptor}
        />
      );
    }

    render(<Sortable />);
    const table = screen.getByRole('grid', { name: 'Rows' });
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('Alpha');

    await user.click(within(table).getByRole('columnheader', { name: 'Name' }));
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('Beta');
  });

  it('passes through single-selection semantics', async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn();

    function Selectable() {
      const [selectedKeys, setSelectedKeys] = useState<Selection>(new Set());
      return (
        <DataTable
          aria-label="Rows"
          columns={COLUMNS}
          items={ROWS}
          rowId={({ item }) => item.id}
          renderCell={renderCell}
          renderMobileCard={renderMobileCard}
          selectionMode="single"
          selectionBehavior="replace"
          selectedKeys={selectedKeys}
          onSelectionChange={(keys) => {
            setSelectedKeys(keys);
            onSelectionChange(keys);
          }}
        />
      );
    }

    render(<Selectable />);
    const table = screen.getByRole('grid', { name: 'Rows' });
    const row = within(table).getByRole('row', { name: /Alpha/ });
    await user.click(row);

    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(
      Array.from(onSelectionChange.mock.calls[0]?.[0] as Selection),
    ).toEqual(['row-1']);
    expect(row).toHaveAttribute('aria-selected', 'true');
  });
});

describe('the row-actions guard (tests/setup/row-actions-standard)', () => {
  function renderWith(actions: ReactNode, name: ReactNode = 'Alpha') {
    return render(
      <DataTable
        aria-label="Rows"
        columns={COLUMNS}
        items={[ROWS[0] as Row]}
        rowId={({ item }) => item.id}
        renderCell={() => name}
        renderMobileCard={renderMobileCard}
        rowActions={() => actions}
      />,
    );
  }

  it('flags a text button in a row and a name that is a link', () => {
    const { container } = renderWith(
      <button type="button">Abrir</button>,
      <a href="/alpha">Alpha</a>,
    );
    expect(rowActionsViolations(container)).toEqual([
      `a text button "Abrir" in a row's actions: use RowViewAction or RowActionsMenu`,
      `the record's name "Alpha" is a link: open it with RowViewAction`,
    ]);
    // Leaves the document clean for the setup's own check.
    cleanup();
  });

  it('accepts text actions only under a named exception it lists', () => {
    const { container } = renderWith(
      <>
        <div data-row-actions-exception="schedules">
          <a href="/alpha">Horários</a>
        </div>
        <div data-row-actions-exception="unlisted">
          <a href="/alpha/edit">Editar</a>
        </div>
      </>,
    );
    expect(rowActionsViolations(container)).toEqual([
      `a text a "Editar" in a row's actions: use RowViewAction or RowActionsMenu`,
    ]);
    cleanup();
  });

  it('accepts icon buttons named for screen readers only', () => {
    const { container } = renderWith(
      <button type="button" aria-label="Ver Alpha">
        <svg aria-hidden />
        <span className="sr-only">Alpha</span>
      </button>,
    );
    expect(rowActionsViolations(container)).toEqual([]);
  });
});
