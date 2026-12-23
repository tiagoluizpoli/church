import { m } from '@church/i18n/messages';
import { CreditCard } from 'lucide-react';
import { useId } from 'react';
import { useBillingProfile } from '../billing-queries';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

/**
 * "Adicione os dados de cobrança", on Faturamento and Módulos: only while a
 * paid Module is on and no Billing Profile is saved, and not while a Courtesy
 * waits for its ending notice. Mount it only for who may see the Church's bills.
 */
export function MissingProfileAlert() {
  const titleId = useId();
  const { data } = useBillingProfile();
  if (!data || data.saved || !data.paidModuleOn || data.courtesyHidesAlert) {
    return null;
  }
  return (
    <Alert role="status" aria-labelledby={titleId} className="radius-surface">
      <CreditCard aria-hidden />
      <AlertTitle id={titleId} className="text-sm">
        {m.billing_profile_alert_title()}
      </AlertTitle>
      <AlertDescription className="text-sm">
        {m.billing_profile_alert_description()}
      </AlertDescription>
    </Alert>
  );
}
