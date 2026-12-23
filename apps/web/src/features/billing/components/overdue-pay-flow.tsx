import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { BILLING_PROFILE_KEY, useBillingProfile } from '../billing-queries';
import { BillingProfileDialog } from './billing-profile-dialog';
import type { OverduePayFlowProps } from './overdue.types';
import { PayNowDialog } from './pay-now-dialog';
import type { GetBillingProfile200 } from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { requestErrorMessage } from '@/shared/utils/request-error-message';

/**
 * The Dados de cobrança first when none is saved and the person may save them,
 * then Pagar agora's dialog.
 */
export function OverduePayFlow({ bill, onClose }: OverduePayFlowProps) {
  const queryClient = useQueryClient();
  const churchId = useCallerCapabilitiesScope()?.churchId;
  const { access } = useCallerCapabilities({ onlyWatches: true });
  const mayChange = access.can({
    permission: 'billing:bills.change',
    record: { churchId: churchId ?? '' },
  });
  const { data: profile, error } = useBillingProfile();

  useEffect(() => {
    if (!error) return;
    toast.error(requestErrorMessage(error));
    onClose();
  }, [error, onClose]);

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
          if (!stored?.saved) onClose();
        }}
      />
    );
  }
  const { billId, month, dueOn, amountCentavos } = bill;
  return (
    <PayNowDialog
      bill={{ id: billId, month, dueOn, totalCentavos: amountCentavos }}
      onClose={onClose}
    />
  );
}
