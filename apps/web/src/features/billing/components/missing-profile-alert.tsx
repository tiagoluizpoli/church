import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { CreditCard } from 'lucide-react';
import { useId, useState } from 'react';
import { useBillingProfile } from '../billing-queries';
import { AddProfileButton } from './add-profile-button';
import type { MissingProfileAlertProps } from './billing-profile.types';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

/**
 * "Adicione os dados de cobrança", on Faturamento and Módulos: only while a
 * paid Module is on and no Billing Profile is saved, and not while a Courtesy
 * waits for its ending notice. Mount it only for who may see the Church's bills.
 * Away from Faturamento it links there; on it, its button opens the dialog.
 */
export function MissingProfileAlert({
  linksToBilling = false,
}: MissingProfileAlertProps) {
  const titleId = useId();
  // Saving takes the reason away; the dialog still has to close and say so.
  const [editing, setEditing] = useState(false);
  const { data } = useBillingProfile();
  const isMissing =
    data && !data.saved && data.paidModuleOn && !data.courtesyHidesAlert;
  if (!isMissing && !editing) return null;
  return (
    <Alert
      role="status"
      aria-labelledby={titleId}
      // On Módulos its text starts where the panels' does.
      className={linksToBilling ? 'px-5 xl:px-6' : undefined}
    >
      <CreditCard aria-hidden />
      <AlertTitle id={titleId} className="text-sm">
        {m.billing_profile_alert_title()}
      </AlertTitle>
      <AlertDescription className="space-y-1 text-sm">
        <p>{m.billing_profile_alert_description()}</p>
        {linksToBilling ? (
          <Link
            to="/app/billing"
            className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4 md:min-h-0"
          >
            {m.billing_profile_add()}
          </Link>
        ) : (
          <AddProfileButton onEditingChange={setEditing} />
        )}
      </AlertDescription>
    </Alert>
  );
}
