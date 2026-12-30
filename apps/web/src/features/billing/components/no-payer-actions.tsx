import { m } from '@church/i18n/messages';
import { useIsInOverdueAlert } from '../billing-standing';
import { AddProfileButton } from './add-profile-button';
import type { BillActionsProps } from './bills.types';

/** In Pagar agora's place on a Bill with no payer: adding one, what paying waits for. */
export function NoPayerActions({ bill }: BillActionsProps) {
  // The alert's Pagar agora asks for the details first.
  if (useIsInOverdueAlert({ billId: bill.id })) return null;
  return (
    <div className="space-y-2 max-sm:w-full">
      <AddProfileButton isMain />
      <p className="text-muted-foreground text-sm">
        {m.billing_bill_no_payer()}
      </p>
    </div>
  );
}
