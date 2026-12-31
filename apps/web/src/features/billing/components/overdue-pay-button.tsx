import { m } from '@church/i18n/messages';
import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import type {
  OverduePayButtonProps,
  OverduePayControl,
  OverduePayProviderProps,
  OverduePayWindow,
} from './overdue.types';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

// The dialogs come with the first press, not with the shell.
const OverduePayFlow = lazy(async () => {
  const { OverduePayFlow: Component } = await import('./overdue-pay-flow');
  return { default: Component };
});

const OverduePayContext = createContext<OverduePayControl>({
  open: () => {},
});

/**
 * Holds the one Pagar agora window above the banner and the alert, so it keeps
 * the Bill it was opened for after either of them moves on or goes away.
 */
export function OverduePayProvider({ children }: OverduePayProviderProps) {
  const [opened, setOpened] = useState<OverduePayWindow>();
  const [isShown, setIsShown] = useState(false);
  const openingBillId = isShown ? undefined : opened?.bill.billId;
  const control = useMemo(
    () => ({
      open: (window: OverduePayWindow) => {
        setIsShown(false);
        setOpened(window);
      },
      openingBillId,
    }),
    [openingBillId],
  );
  const onShown = useCallback(() => setIsShown(true), []);
  return (
    <OverduePayContext.Provider value={control}>
      {children}
      {opened ? (
        <Suspense fallback={null}>
          <OverduePayFlow
            {...opened}
            onShown={onShown}
            onClose={() => setOpened(undefined)}
          />
        </Suspense>
      ) : null}
    </OverduePayContext.Provider>
  );
}

/** Pagar agora for an overdue Bill, on the banner and on Faturamento's alert. */
export function OverduePayButton({ bill, label }: OverduePayButtonProps) {
  const { open, openingBillId } = useContext(OverduePayContext);
  const isOpening = openingBillId === bill.billId;
  return (
    <Button
      type="button"
      className="min-h-11 max-sm:w-full md:min-h-0"
      aria-label={label}
      disabled={isOpening}
      // Keyboard focus stays on it while its window loads.
      focusableWhenDisabled
      onClick={({ currentTarget }) => open({ bill, trigger: currentTarget })}
    >
      {isOpening ? <Spinner /> : null}
      {m.billing_pay_now()}
    </Button>
  );
}
