import { m } from '@church/i18n/messages';
import { CalendarClock, Receipt } from 'lucide-react';
import { useId } from 'react';
import { BillDates } from './bill-dates';
import { BillHelp } from './bill-help';
import { BillInvoice } from './bill-invoice';
import { BillParts } from './bill-parts';
import { BillReceipt } from './bill-receipt';
import { BillStandingBadge } from './bill-standing-badge';
import { billMonth } from './bill-text';
import type { PastBillWindowProps } from './bills.types';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Button } from '@/components/ui/button';
import { ToneChip } from '@/shared/components/tone-chip';

/** A past Bill opened from its eye: its dates, what became of it, its parts and its total, and Pagar agora while it can be paid. */
export function PastBillWindow({
  bill,
  isOpen,
  showsServiceInvoices,
  nameOf,
  onPay,
  onClose,
}: PastBillWindowProps) {
  const id = useId();
  return (
    <ResponsiveFormSurface
      open={isOpen}
      medium
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={m.billing_bill_title({ month: billMonth(bill.month) })}
      // The footer's own Fechar is there only beside Pagar agora.
      closeLabel={
        bill.canPay
          ? m.billing_bill_dismiss({ month: billMonth(bill.month) })
          : undefined
      }
      footer={
        bill.canPay ? (
          <>
            <Button type="button" variant="outline" onClick={onClose}>
              {m.shell_close()}
            </Button>
            <Button type="button" onClick={onPay}>
              {m.billing_pay_now()}
            </Button>
          </>
        ) : undefined
      }
      data-testid="past-bill-window"
    >
      <div className="grid gap-4 md:grid-cols-2">
        <section
          aria-labelledby={`${id}-charged`}
          className="surface-subtle space-y-3 p-4"
        >
          <div className="flex items-center gap-3">
            <ToneChip icon={Receipt} tone="time" />
            <h3 id={`${id}-charged`} className="font-semibold text-sm">
              {m.billing_bill_charged()}
            </h3>
          </div>
          <BillParts bill={bill} nameOf={nameOf} />
        </section>
        <section
          aria-labelledby={`${id}-standing`}
          className="surface-subtle space-y-3 p-4"
        >
          <div className="flex items-center gap-3">
            <ToneChip icon={CalendarClock} tone="notice" />
            <h3 id={`${id}-standing`} className="font-semibold text-sm">
              {m.billing_past_column_status()}
            </h3>
            <BillStandingBadge bill={bill} />
          </div>
          <BillDates bill={bill} />
          {bill.canOpenReceipt ? <BillReceipt bill={bill} /> : null}
          {showsServiceInvoices && bill.serviceInvoice ? (
            <div className="space-y-2 border-t pt-3">
              <p className="text-muted-foreground text-sm">
                {m.billing_invoice_title()}
              </p>
              <BillInvoice bill={bill} />
            </div>
          ) : null}
        </section>
        <div className="md:col-span-2">
          <BillHelp month={bill.month} />
        </div>
      </div>
    </ResponsiveFormSurface>
  );
}
