import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { toast } from 'sonner';
import {
  BILL_PAYMENT_KEY,
  BILLING_PROFILE_KEY,
  useBillingProfile,
} from '../billing-queries';
import { useBillingStanding } from '../billing-standing';
import { BillingProfileDialog } from './billing-profile-dialog';
import type { OverduePayFlowProps } from './overdue.types';
import { PayNowDialog } from './pay-now-dialog';
import type { GetBillingProfile200 } from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { requestErrorMessage } from '@/shared/utils/request-error-message';

/** Back to the button, or to the page's heading when the button is gone. */
function focusAfterClose(trigger: HTMLElement) {
  // After the closing dialog has put focus wherever it could.
  setTimeout(() => {
    const target = trigger.isConnected
      ? trigger
      : (document.querySelector<HTMLElement>('main h1, h1') ??
        document.querySelector('main'));
    if (!target) return;
    // A heading or <main> takes focus only with a tab stop of -1.
    if (target !== trigger) target.tabIndex = -1;
    target.focus();
  });
}

/**
 * The Dados de cobrança first when none is saved and the person may save them,
 * then Pagar agora's dialog.
 */
export function OverduePayFlow({
  bill,
  trigger,
  onShown,
  onClose,
}: OverduePayFlowProps) {
  const queryClient = useQueryClient();
  const churchId = useCallerCapabilitiesScope()?.churchId;
  const { access } = useCallerCapabilities({ onlyWatches: true });
  const mayChange = access.can({
    permission: 'billing:bills.change',
    record: { churchId: churchId ?? '' },
  });
  const { data: profile, error } = useBillingProfile();
  const { data: standing } = useBillingStanding();
  const isNoLongerOverdue =
    standing !== undefined &&
    !standing.overdueBills.some(({ billId }) => billId === bill.billId);
  const close = useCallback(() => {
    onClose();
    focusAfterClose(trigger);
  }, [onClose, trigger]);

  // Paid, most likely: reading the payment again takes the old codes away.
  useEffect(() => {
    if (!isNoLongerOverdue) return;
    void queryClient.invalidateQueries({
      queryKey: [...BILL_PAYMENT_KEY, churchId, bill.billId],
    });
  }, [isNoLongerOverdue, churchId, bill.billId, queryClient]);

  useEffect(() => {
    if (!error) return;
    toast.error(requestErrorMessage(error));
    close();
  }, [error, close]);

  const isShown = profile !== undefined;
  useEffect(() => {
    if (isShown) onShown();
  }, [isShown, onShown]);

  if (!profile) return null;
  if (!profile.saved && mayChange) {
    return (
      <BillingProfileDialog
        profile={profile}
        // Saving swaps this dialog for Pagar agora; leaving it unsaved ends here.
        onClose={() => {
          const stored = queryClient.getQueryData<GetBillingProfile200>([
            ...BILLING_PROFILE_KEY,
            churchId,
          ]);
          if (!stored?.saved) close();
        }}
      />
    );
  }
  const { billId, month, dueOn, amountCentavos } = bill;
  return (
    <PayNowDialog
      bill={{ id: billId, month, dueOn, totalCentavos: amountCentavos }}
      noLongerOverdue={isNoLongerOverdue}
      onClose={close}
    />
  );
}
