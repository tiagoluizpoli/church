import { m } from '@church/i18n/messages';
import { lazy, Suspense, useState } from 'react';
import type { OverduePayButtonProps } from './overdue.types';
import { Button } from '@/components/ui/button';

// The dialogs come with the first press, not with the shell.
const OverduePayFlow = lazy(async () => {
  const { OverduePayFlow: Component } = await import('./overdue-pay-flow');
  return { default: Component };
});

/** Pagar agora for an overdue Bill, on the banner and on Faturamento's alert. */
export function OverduePayButton({ bill, label }: OverduePayButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        className="min-h-11 md:min-h-0"
        aria-label={label}
        onClick={() => setOpen(true)}
      >
        {m.billing_pay_now()}
      </Button>
      {open ? (
        <Suspense fallback={null}>
          <OverduePayFlow bill={bill} onClose={() => setOpen(false)} />
        </Suspense>
      ) : null}
    </>
  );
}
