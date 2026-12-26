import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { CreditCard } from 'lucide-react';
import { useId } from 'react';
import { useBillingProfile } from '../billing-queries';
import type { MissingProfileAlertProps } from './billing-profile.types';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

/**
 * "Adicione os dados de cobrança", on Faturamento and Módulos: only while a
 * paid Module is on and no Billing Profile is saved, and not while a Courtesy
 * waits for its ending notice. Mount it only for who may see the Church's bills.
 * Away from Faturamento it links there.
 */
export function MissingProfileAlert({
  linksToBilling = false,
}: MissingProfileAlertProps) {
  const titleId = useId();
  const { data } = useBillingProfile();
  if (!data || data.saved || !data.paidModuleOn || data.courtesyHidesAlert) {
    return null;
  }
  return (
    <Alert role="status" aria-labelledby={titleId}>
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
            {m.billing_profile_alert_open()}
          </Link>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
