import { m } from '@church/i18n/messages';
import { CircleCheck } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { BillReceipt } from './bill-receipt';
import { billMonth } from './bill-text';
import type { PaymentConfirmedProps } from './bills.types';
import { Button } from '@/components/ui/button';

/**
 * "Pagamento confirmado" in Pagar agora. The region is there from the start,
 * empty, so a screen reader reads it out when the payment comes.
 */
export function PaymentConfirmed({
  isPaid,
  bill,
  onClose,
}: PaymentConfirmedProps) {
  const region = useRef<HTMLDivElement>(null);

  // The codes go, and a focused button with them: keep the focus in the dialog.
  useEffect(() => {
    if (!isPaid || document.activeElement !== document.body) return;
    region.current?.focus();
  }, [isPaid]);

  return (
    <div
      ref={region}
      role="status"
      tabIndex={-1}
      className="outline-none"
      data-testid="payment-confirmed"
    >
      {isPaid ? (
        <div className="motion-safe:fade-in motion-safe:zoom-in-95 flex flex-col items-center justify-center gap-1 py-4 text-center motion-safe:animate-in motion-safe:duration-200 md:min-h-60">
          <CircleCheck
            aria-hidden
            // The tick draws itself once; where that isn't supported it is simply there.
            className="mb-2 size-12 text-meter-success [&_path]:transition-[stroke-dashoffset] [&_path]:delay-150 [&_path]:duration-500 [&_path]:[stroke-dasharray:10] starting:[&_path]:[stroke-dashoffset:10] motion-reduce:[&_path]:transition-none"
          />
          <p className="font-semibold text-lg">
            {m.billing_pay_confirmed_title()}
          </p>
          <p className="text-muted-foreground text-sm">
            {m.billing_pay_confirmed_description({
              month: billMonth(bill.month),
            })}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 max-sm:w-full max-sm:flex-col max-sm:items-stretch">
            <BillReceipt bill={bill} />
            <Button
              type="button"
              className="min-h-11 md:min-h-0"
              onClick={onClose}
            >
              {m.shell_close()}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
