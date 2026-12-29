import { m } from '@church/i18n/messages';
import { CircleAlert } from 'lucide-react';
import { useModuleLock, useSeesBills } from '../billing-standing';
import type { ModulesOverdueAlertProps } from './overdue.types';
import { Alert, AlertDescription } from '@/components/ui/alert';

/**
 * Módulos's overdue alert (spec #1552, section 12), for who doesn't have the
 * shell's banner: an Admin while turning on is refused and the Lock neither
 * applies nor waits. It names no money. The Owner and Finance have the banner
 * from overdue on.
 */
export function ModulesOverdueAlert({
  turnOnBlocked,
}: ModulesOverdueAlertProps) {
  const seesBills = useSeesBills();
  const { locked, lockWaiting } = useModuleLock();
  const hasBanner = seesBills || locked || lockWaiting;
  if (!turnOnBlocked || hasBanner) return null;
  return (
    <Alert role="status" className="px-5 xl:px-6">
      <CircleAlert aria-hidden />
      <AlertDescription className="text-sm">
        {m.error_module_turn_on_blocked()}
      </AlertDescription>
    </Alert>
  );
}
