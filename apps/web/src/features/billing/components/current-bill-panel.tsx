import { m } from '@church/i18n/messages';
import { useId } from 'react';
import { useNextBill } from '../billing-queries';
import { BillDates } from './bill-dates';
import { BillHelp } from './bill-help';
import { BillInvoice } from './bill-invoice';
import { BillParts } from './bill-parts';
import { BillReceipt } from './bill-receipt';
import { BillStandingBadge } from './bill-standing-badge';
import { billPastDue } from './bill-text';
import type { CurrentBillPanelProps } from './bills.types';
import { nextChargeText } from './next-charge-text';
import { NoPayerActions } from './no-payer-actions';
import { PayBillActions } from './pay-now-dialog';
import { cn } from '@/lib/utils';
import { formatCentavos } from '@/shared/billing/format-centavos';
import { useTimezone } from '@/shared/hooks/use-timezone';

const LEAD =
  'pt-2 text-pretty font-semibold text-2xl leading-snug tabular-nums';

/**
 * Fatura atual, the page's answer: what this month's Bill comes to and by
 * when, beside the ways to pay it, then its lines; or that a payment is being
 * prepared, unless billing is off. With no Bill and nothing unpaid it says so,
 * and what comes next.
 */
export function CurrentBillPanel({
  bill,
  hasUnpaidBills,
  isBillingOff,
  isPixAutomatic,
  lacksPayer,
  showsServiceInvoices,
  nameOf,
}: CurrentBillPanelProps) {
  const titleId = useId();
  const { churchTimezone: timeZone } = useTimezone();
  const { data: nextBill } = useNextBill({
    changes: [],
    enabled: true,
    onlyWatches: true,
  });
  const isPastDue = bill ? billPastDue({ dueOn: bill.dueOn, timeZone }) : false;
  // One that asks for no payment keeps its amount among its lines.
  const leadsWithTotal = bill !== null && bill.standing !== 'nothing-to-pay';
  // Nothing is left to pay, this month's Bill or another.
  const isSettled =
    !hasUnpaidBills &&
    (bill?.standing === 'paid' || bill?.standing === 'nothing-to-pay');
  const nextCharge =
    nextBill && !isBillingOff ? nextChargeText(nextBill) : null;

  return (
    <section
      aria-labelledby={titleId}
      className="surface-panel workspace-panel-lg space-y-4"
      data-testid="current-bill"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={titleId} className="workspace-section-title">
              {m.billing_current_title()}
            </h2>
            {bill ? <BillStandingBadge bill={bill} /> : null}
          </div>
          {bill && leadsWithTotal ? (
            <p className={LEAD} data-testid="current-bill-total">
              {formatCentavos({ centavos: bill.totalCentavos })}
            </p>
          ) : null}
          {bill ? (
            <>
              <BillDates bill={bill} showsMonth />
              {isSettled ? (
                <p className="text-pretty text-muted-foreground text-sm">
                  {m.billing_current_clear()}
                  {nextCharge ? `. ${nextCharge}` : '.'}
                </p>
              ) : null}
            </>
          ) : hasUnpaidBills ? (
            <p className="text-muted-foreground text-sm">
              {m.billing_current_none()}
            </p>
          ) : (
            <>
              <p className={LEAD}>{m.billing_current_clear()}</p>
              <p className="text-pretty text-muted-foreground text-sm empty:hidden">
                {nextCharge}
              </p>
            </>
          )}
        </div>
        {bill?.standing === 'no-payer' ? <NoPayerActions bill={bill} /> : null}
        {bill ? (
          <PayBillActions bill={bill} isPixAutomatic={isPixAutomatic} />
        ) : null}
      </div>
      {bill ? (
        <>
          <div className={cn('space-y-4', leadsWithTotal && 'border-t pt-4')}>
            <BillParts
              bill={bill}
              nameOf={nameOf}
              showsTotal={!leadsWithTotal}
            />
          </div>
          {(bill.standing === 'open' || bill.standing === 'overdue') &&
          !bill.canPay &&
          !lacksPayer &&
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
          <div className="flex flex-wrap items-center gap-2 empty:hidden">
            {bill.canOpenReceipt ? <BillReceipt bill={bill} /> : null}
            {showsServiceInvoices && bill.serviceInvoice ? (
              <BillInvoice bill={bill} />
            ) : null}
          </div>
          <BillHelp month={bill.month} />
        </>
      ) : null}
    </section>
  );
}
