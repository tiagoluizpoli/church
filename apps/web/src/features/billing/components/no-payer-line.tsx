import { m } from '@church/i18n/messages';
import { useState } from 'react';
import { useBillingProfile } from '../billing-queries';
import { BillingProfileDialog } from './billing-profile-dialog';
import { Button } from '@/components/ui/button';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

/**
 * Fatura atual's line for a Bill with no payer, with the way to add one: the
 * dialog of Dados de cobrança, for who may change it.
 */
export function NoPayerLine() {
  const [editing, setEditing] = useState(false);
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const mayChange = access.can({
    permission: 'billing:bills.change',
    record: { churchId },
  });
  const { data: profile } = useBillingProfile();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="text-pretty text-muted-foreground text-sm">
        {m.billing_bill_no_payer()}
      </p>
      {mayChange && profile && !profile.saved ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 md:min-h-0"
          onClick={() => setEditing(true)}
        >
          {m.billing_profile_add()}
        </Button>
      ) : null}
      {editing && mayChange && profile ? (
        <BillingProfileDialog
          profile={profile}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </div>
  );
}
