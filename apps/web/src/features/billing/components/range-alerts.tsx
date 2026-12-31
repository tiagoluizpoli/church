import { m } from '@church/i18n/messages';
import { Users } from 'lucide-react';
import type { RangeAlertsProps } from './bills.types';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { formatListPrice } from '@/shared/billing/format-list-price';
import { rangeText } from '@/shared/billing/member-range-text';

/**
 * "perto da próxima faixa", with what each paid Module would cost there, and
 * "mudou de faixa", only while they hold.
 */
export function RangeAlerts({ alerts, nameOf }: RangeAlertsProps) {
  return alerts.map((alert) => (
    <Alert
      key={alert.kind}
      role="status"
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
        {alert.kind === 'approaching' && alert.modules.length > 0 ? (
          <ul>
            {alert.modules.map(({ module, priceReais, nextPriceReais }) => (
              <li key={module}>
                {m.billing_alert_approaching_price({
                  module: nameOf(module),
                  price: formatListPrice({ priceReais }),
                  next: formatListPrice({ priceReais: nextPriceReais }),
                })}
              </li>
            ))}
          </ul>
        ) : null}
      </AlertDescription>
    </Alert>
  ));
}
