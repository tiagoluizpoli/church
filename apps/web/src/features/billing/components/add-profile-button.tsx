import { m } from '@church/i18n/messages';
import { useState } from 'react';
import { useBillingProfile } from '../billing-queries';
import type { AddProfileButtonProps } from './billing-profile.types';
import { BillingProfileDialog } from './billing-profile-dialog';
import { Button } from '@/components/ui/button';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

/**
 * "Adicionar dados de cobrança" beside what asks for them: the dialog of Dados
 * de cobrança, while none is saved and for who may change it.
 */
export function AddProfileButton({ onEditingChange }: AddProfileButtonProps) {
  const [editing, setEditing] = useState(false);
  const edit = (next: boolean) => {
    setEditing(next);
    onEditingChange?.(next);
  };
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const mayChange = access.can({
    permission: 'billing:bills.change',
    record: { churchId },
  });
  const { data: profile } = useBillingProfile();
  if (!mayChange || !profile) return null;

  return (
    <>
      {profile.saved ? null : (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 md:min-h-0"
          onClick={() => edit(true)}
        >
          {m.billing_profile_add()}
        </Button>
      )}
      {editing ? (
        <BillingProfileDialog profile={profile} onClose={() => edit(false)} />
      ) : null}
    </>
  );
}
