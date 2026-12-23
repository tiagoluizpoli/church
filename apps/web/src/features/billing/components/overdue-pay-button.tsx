import { m } from '@church/i18n/messages';
import { createContext, lazy, Suspense, useContext, useState } from 'react';
import type {
  OpenOverduePay,
  OverduePayButtonProps,
  OverduePayProviderProps,
  OverduePayWindow,
} from './overdue.types';
import { Button } from '@/components/ui/button';

// The dialogs come with the first press, not with the shell.
const OverduePayFlow = lazy(async () => {
  const { OverduePayFlow: Component } = await import('./overdue-pay-flow');
  return { default: Component };
});

const OpenOverduePayContext = createContext<OpenOverduePay>(() => {});

/**
 * Holds the one Pagar agora window above the banner and the alert, so it keeps
 * the Bill it was opened for after either of them moves on or goes away.
 */
export function OverduePayProvider({ children }: OverduePayProviderProps) {
  const [opened, setOpened] = useState<OverduePayWindow>();
  return (
    <OpenOverduePayContext.Provider value={setOpened}>
      {children}
      {opened ? (
        <Suspense fallback={null}>
          <OverduePayFlow {...opened} onClose={() => setOpened(undefined)} />
        </Suspense>
      ) : null}
    </OpenOverduePayContext.Provider>
  );
}

/** Pagar agora for an overdue Bill, on the banner and on Faturamento's alert. */
export function OverduePayButton({ bill, label }: OverduePayButtonProps) {
  const open = useContext(OpenOverduePayContext);
  return (
    <Button
      type="button"
      className="min-h-11 md:min-h-0"
      aria-label={label}
      onClick={({ currentTarget }) => open({ bill, trigger: currentTarget })}
    >
      {m.billing_pay_now()}
    </Button>
  );
}
