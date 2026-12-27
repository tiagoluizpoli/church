import { m } from '@church/i18n/messages';
import { AddProfileButton } from './add-profile-button';

/** Fatura atual's line for a Bill with no payer, with the way to add one. */
export function NoPayerLine() {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="text-pretty text-muted-foreground text-sm">
        {m.billing_bill_no_payer()}
      </p>
      <AddProfileButton />
    </div>
  );
}
