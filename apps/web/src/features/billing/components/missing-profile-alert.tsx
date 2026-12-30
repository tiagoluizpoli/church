import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { CreditCard } from 'lucide-react';
import { useId, useState } from 'react';
import { useBillingProfile } from '../billing-queries';
import { AddProfileButton } from './add-profile-button';
import type { MissingProfileAlertProps } from './billing-profile.types';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';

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
  // On Módulos it only points the way: one line.
  if (linksToBilling) {
    return (
      <Alert
        role="status"
        aria-labelledby={titleId}
        className="flex items-center gap-x-3 border-amber-500/30 bg-amber-500/8 px-4 text-sm md:px-5"
      >
        <CreditCard
          aria-hidden
          className="shrink-0 text-amber-700! dark:text-amber-300!"
        />
        <p className="min-w-0 flex-1 text-pretty">
          <span id={titleId} className="font-semibold">
            {m.billing_profile_alert_title()}
          </span>
          <span className="text-muted-foreground max-md:hidden">
            {'. '}
            {m.billing_profile_alert_short()}
          </span>
        </p>
        <Link
          to="/app/billing"
          aria-label={m.billing_profile_add()}
          className={buttonVariants({
            variant: 'outline',
            className: 'max-md:min-h-11',
          })}
        >
          {m.billing_profile_alert_add()}
        </Link>
      </Alert>
    );
  }
  return (
    <Alert role="status" aria-labelledby={titleId}>
      <CreditCard aria-hidden />
      <AlertTitle id={titleId} className="text-sm">
        {m.billing_profile_alert_title()}
      </AlertTitle>
      <AlertDescription className="space-y-1 text-sm">
        <p>{m.billing_profile_alert_description()}</p>
        <AddProfileButton onEditingChange={setEditing} />
      </AlertDescription>
    </Alert>
  );
}
