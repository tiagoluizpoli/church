import { m } from '@church/i18n/messages';
import { CircleAlert } from 'lucide-react';
import { useBillingStanding, useSeesBills } from '../billing-standing';
import type { ModulesOverdueAlertProps } from './overdue.types';
import { Alert, AlertDescription } from '@/components/ui/alert';

/**
 * Módulos's overdue alert (spec #1552, section 12): the Owner's own words from
 * the standing, or for who may not see bills, the neutral ones from
 * `turnOnBlocked`, which name no money.
 */
export function ModulesOverdueAlert({
  turnOnBlocked,
}: ModulesOverdueAlertProps) {
  const seesBills = useSeesBills();
  const { data } = useBillingStanding();
  const isOverdue = (data?.overdueBills.length ?? 0) > 0;
  const text = seesBills
    ? isOverdue
      ? m.error_bill_overdue()
      : null
    : turnOnBlocked
      ? m.error_module_turn_on_blocked()
      : null;
  if (!text) return null;
  return (
    <Alert role="status">
      <CircleAlert aria-hidden />
      <AlertDescription className="text-sm">{text}</AlertDescription>
    </Alert>
  );
}
