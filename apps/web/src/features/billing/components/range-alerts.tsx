import { m } from '@church/i18n/messages';
import { Users } from 'lucide-react';
import type { RangeAlertsProps } from './bills.types';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { rangeText } from '@/shared/billing/member-range-text';

/** "perto da próxima faixa" and "mudou de faixa", only while they hold. */
export function RangeAlerts({ alerts }: RangeAlertsProps) {
  return alerts.map((alert) => (
    <Alert
      key={alert.kind}
      role="status"
      className="radius-surface"
      data-testid={`range-alert-${alert.kind}`}
    >
      <Users aria-hidden />
      <AlertTitle className="text-sm">
        {alert.kind === 'approaching'
          ? m.billing_alert_approaching_title()
          : m.billing_alert_crossed_title()}
      </AlertTitle>
      <AlertDescription className="text-sm">
        {alert.kind === 'approaching'
          ? m.billing_alert_approaching_description({
              range: rangeText(alert.nextRange),
            })
          : m.billing_alert_crossed_description({
              range: rangeText(alert.memberRange),
              previous: rangeText(alert.previousRange),
            })}
      </AlertDescription>
    </Alert>
  ));
}
