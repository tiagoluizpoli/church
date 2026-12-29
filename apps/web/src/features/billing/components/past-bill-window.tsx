import { m } from '@church/i18n/messages';
import { BillDates } from './bill-dates';
import { BillInvoice } from './bill-invoice';
import { BillParts } from './bill-parts';
import { BillStandingBadge } from './bill-standing-badge';
import { billMonth } from './bill-text';
import type { PastBillWindowProps } from './bills.types';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';

/** A past Bill opened from its eye: its dates, what became of it, its parts and its total. */
export function PastBillWindow({
  bill,
  isOpen,
  showsServiceInvoices,
  nameOf,
  onClose,
}: PastBillWindowProps) {
  return (
    <ResponsiveFormSurface
      open={isOpen}
      medium
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={m.billing_bill_title({ month: billMonth(bill.month) })}
      data-testid="past-bill-window"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <BillStandingBadge bill={bill} />
          <BillDates bill={bill} />
        </div>
        <BillParts bill={bill} nameOf={nameOf} />
        {showsServiceInvoices && bill.serviceInvoice ? (
          <BillInvoice bill={bill} />
        ) : null}
      </div>
    </ResponsiveFormSurface>
  );
}
