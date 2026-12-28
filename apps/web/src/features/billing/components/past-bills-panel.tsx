import { m } from '@church/i18n/messages';
import { useId } from 'react';
import { useBills } from '../billing-queries';
import { BillInvoice } from './bill-invoice';
import { BillStandingBadge } from './bill-standing-badge';
import { billMonth } from './bill-text';
import type { BillPanelProps, ChurchBill } from './bills.types';
import { PayNowRowAction } from './pay-now-dialog';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { formatCentavos } from '@/shared/billing/format-centavos';
import { RetryAlert } from '@/shared/components/retry-alert';

/**
 * Faturas anteriores (spec #1551, section 10): the Bills before this month,
 * latest first as the server orders them, with Pagar agora in the ⋯ menu of a
 * row that can be paid; its dialog holds the boleto and the provider's page (Kit,
 * 2026-12-22).
 */
export function PastBillsPanel({ nameOf }: BillPanelProps) {
  const titleId = useId();
  const query = useBills();
  const bills = query.data?.pages.flatMap((page) => page.bills) ?? [];
  const showsInvoices = query.data?.pages.some(
    (page) => page.showsServiceInvoices,
  );
  const modulesOf = (bill: ChurchBill) =>
    [...new Set(bill.lines.map(({ module }) => nameOf(module)))].join(', ');

  return (
    <section
      aria-labelledby={titleId}
      className="surface-panel workspace-panel-lg space-y-4"
      data-testid="past-bills"
    >
      <h2 id={titleId} className="workspace-section-title">
        {m.billing_past_title()}
      </h2>
      {query.data ? (
        bills.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {m.billing_past_empty()}
          </p>
        ) : (
          <DataTable<ChurchBill>
            aria-label={m.billing_past_title()}
            columns={[
              {
                id: 'month',
                name: m.billing_past_column_month(),
                isRowHeader: true,
              },
              { id: 'modules', name: m.billing_past_column_modules() },
              { id: 'amount', name: m.billing_past_column_amount() },
              { id: 'status', name: m.billing_past_column_status() },
              ...(showsInvoices
                ? [{ id: 'invoice', name: m.billing_invoice_title() }]
                : []),
              { id: 'actions', name: m.billing_past_column_actions() },
            ]}
            items={bills}
            rowId={({ item }) => item.id}
            renderCell={({ item, column }) => {
              if (column.id === 'modules') return modulesOf(item);
              if (column.id === 'amount')
                return (
                  <span className="tabular-nums">
                    {formatCentavos({ centavos: item.totalCentavos })}
                  </span>
                );
              if (column.id === 'status')
                return <BillStandingBadge bill={item} />;
              if (column.id === 'invoice')
                return <BillInvoice bill={item} compact />;
              if (column.id === 'actions')
                return <PayNowRowAction bill={item} />;
              return (
                <span className="font-medium">{billMonth(item.month)}</span>
              );
            }}
            renderMobileCard={({ item }) => (
              // The house phone card (as on Ministérios), so one Bill never runs into the next.
              <div className="surface-subtle workspace-panel space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="font-medium">{billMonth(item.month)}</span>
                    <BillStandingBadge bill={item} />
                  </div>
                  <PayNowRowAction bill={item} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-muted-foreground text-sm">
                    {modulesOf(item)}
                  </span>
                  <span className="font-medium tabular-nums">
                    {formatCentavos({ centavos: item.totalCentavos })}
                  </span>
                </div>
                {showsInvoices && item.serviceInvoice ? (
                  <BillInvoice bill={item} />
                ) : null}
              </div>
            )}
          />
        )
      ) : query.isError ? (
        <RetryAlert
          testId="past-bills-error"
          message={m.billing_past_load_error()}
          onRetry={() => void query.refetch()}
          disabled={query.isFetching}
        />
      ) : (
        <Pending label={m.billing_past_title()}>
          <Skeleton className="h-28 w-full" />
        </Pending>
      )}
      {query.isFetchNextPageError ? (
        <RetryAlert
          testId="past-bills-more-error"
          message={m.billing_past_load_error()}
          onRetry={() => void query.fetchNextPage()}
        />
      ) : null}
      {query.hasNextPage && !query.isFetchNextPageError ? (
        <Button
          type="button"
          variant="outline"
          disabled={query.isFetchingNextPage}
          className="min-h-11 w-full md:min-h-0 md:w-auto"
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? <Spinner /> : null}
          {query.isFetchingNextPage
            ? m.billing_past_loading_more()
            : m.billing_past_load_more()}
        </Button>
      ) : null}
    </section>
  );
}
