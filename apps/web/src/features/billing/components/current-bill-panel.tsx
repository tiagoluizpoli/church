import { m } from '@church/i18n/messages';
import { useId } from 'react';
import { BillDates } from './bill-dates';
import { BillInvoice } from './bill-invoice';
import { BillParts } from './bill-parts';
import { BillStandingBadge } from './bill-standing-badge';
import { billPastDue } from './bill-text';
import type { CurrentBillPanelProps } from './bills.types';
import { NoPayerLine } from './no-payer-line';
import { PayNowButton } from './pay-now-dialog';
import { useTimezone } from '@/shared/hooks/use-timezone';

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
        {bill ? <BillDates bill={bill} showsMonth /> : null}
      </div>
      {bill ? (
        <>
          <BillParts bill={bill} nameOf={nameOf} />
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
