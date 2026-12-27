import { m } from '@church/i18n/messages';
import { useEffect, useRef } from 'react';
import { billMonth } from './bill-text';
import type { PaymentConfirmedProps } from './bills.types';

/**
 * "Pagamento confirmado" in Pagar agora. The region is there from the start,
 * empty, so a screen reader reads it out when the payment comes.
 */
export function PaymentConfirmed({ isPaid, month }: PaymentConfirmedProps) {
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
        <div className="pt-2 md:pt-0">
          <p className="font-semibold text-base">
            {m.billing_pay_confirmed_title()}
          </p>
          <p className="text-muted-foreground text-sm">
            {m.billing_pay_confirmed_description({ month: billMonth(month) })}
          </p>
        </div>
      ) : null}
    </div>
  );
}
