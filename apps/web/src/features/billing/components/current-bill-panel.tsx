import { m } from '@church/i18n/messages';
import { parseInstant, today } from '@lunalabs/time';
import { useId } from 'react';
import { BillInvoice } from './bill-invoice';
import { BillStandingBadge } from './bill-standing-badge';
import { billDay, billLineText, billMonth, billPastDue } from './bill-text';
import type { BillStanding, CurrentBillPanelProps } from './bills.types';
import { NoPayerLine } from './no-payer-line';
import { PayNowButton } from './pay-now-dialog';
import { cn } from '@/lib/utils';
import { formatCentavos } from '@/shared/billing/format-centavos';
import { useTimezone } from '@/shared/hooks/use-timezone';

/** The standings whose due day is still to be met. */
const OWED = new Set<BillStanding>(['open', 'overdue', 'no-payer']);

/**
 * Fatura atual: this month's Bill with its status and lines, and Pagar agora
 * while it can be paid, or that it is being prepared, unless billing is off. With no Bill, one line says so.
 */
export function CurrentBillPanel({
  bill,
  isBillingOff,
  showsServiceInvoices,
  nameOf,
}: CurrentBillPanelProps) {
  const titleId = useId();
  const { churchTimezone: timeZone } = useTimezone();
  const isPastDue = bill ? billPastDue({ dueOn: bill.dueOn, timeZone }) : false;
  const isOwed = bill ? OWED.has(bill.standing) : false;

  return (
    <section
      aria-labelledby={titleId}
      className="surface-panel workspace-panel-lg space-y-4"
      data-testid="current-bill"
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id={titleId} className="workspace-section-title">
            {m.billing_current_title()}
          </h2>
          {bill ? <BillStandingBadge bill={bill} /> : null}
        </div>
        {bill ? (
          <p className="text-muted-foreground text-sm">
            <span>{billMonth(bill.month)}</span>
            {' · '}
            {m.billing_bill_issued({
              issued: billDay(
                today({
                  instant: parseInstant({ value: bill.issuedAt }),
                  timeZone,
                }),
              ),
            })}
            {' · '}
            <span
              className={cn(
                'whitespace-nowrap',
                isOwed && 'font-semibold text-foreground',
              )}
            >
              {(isPastDue ? m.billing_bill_due_past : m.billing_bill_due)({
                due: billDay(bill.dueOn),
              })}
            </span>
          </p>
        ) : null}
      </div>
      {bill ? (
        <>
          {bill.lines.length > 0 ? (
            <ul className="divide-y divide-border">
              {bill.lines.map((line) => (
                <li
                  key={`${line.module}-${line.kind}`}
                  className="flex items-baseline justify-between gap-3 py-2 first:pt-0"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-sm">{nameOf(line.module)}</p>
                    <p className="text-muted-foreground text-sm">
                      {billLineText({ line })}
                    </p>
                  </div>
                  <span className="shrink-0 font-medium text-sm tabular-nums">
                    {formatCentavos({ centavos: line.amountCentavos })}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex items-baseline justify-between gap-3 border-t pt-3">
            <span className="font-semibold text-base">
              {m.next_bill_total()}
            </span>
            <span className="font-semibold text-lg tabular-nums">
              {formatCentavos({ centavos: bill.totalCentavos })}
            </span>
          </div>
          {bill.forgivenReason ? (
            <p className="text-pretty text-muted-foreground text-sm">
              {bill.forgivenReason === 'below_minimum'
                ? m.billing_bill_forgiven_below_minimum()
                : m.billing_bill_forgiven_waived()}
            </p>
          ) : null}
          {bill.standing === 'no-payer' ? <NoPayerLine /> : null}
          {(bill.standing === 'open' || bill.standing === 'overdue') &&
          !bill.canPay &&
          !isBillingOff ? (
            <p
              className="text-pretty text-muted-foreground text-sm"
              data-testid="current-bill-preparing"
            >
              {m.billing_pay_preparing()}
            </p>
          ) : null}
          {/* Overdue has the same line in the alert above. */}
          {bill.standing === 'open' && isPastDue && bill.canPay ? (
            <p className="text-pretty text-muted-foreground text-sm">
              {m.billing_bill_clearing()}
            </p>
          ) : null}
          {showsServiceInvoices && bill.serviceInvoice ? (
            <BillInvoice bill={bill} />
          ) : null}
          <PayNowButton bill={bill} />
        </>
      ) : (
        <p className="text-muted-foreground text-sm">
          {m.billing_current_none()}
        </p>
      )}
    </section>
  );
}
