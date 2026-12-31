import { m } from '@church/i18n/messages';
import { billDay } from './bill-text';
import type { OverdueBannerTextInput } from './overdue.types';

/**
 * The banner's sentence for who may see the bills, or null for none. Days late
 * and the Lock date are the server's; without them only the Lock facts show.
 */
export function overdueBannerText({
  locked,
  lockWaiting,
  nothingToLock,
  bill,
}: OverdueBannerTextInput): string | null {
  if (locked) return m.billing_lock_banner_locked();
  if (lockWaiting) {
    if (!bill) return m.billing_overdue_lock_waiting();
    const { daysLate: days } = bill;
    if (days === 0) return m.billing_lock_banner_waiting_today();
    if (days === 1) return m.billing_lock_banner_waiting_one();
    return m.billing_lock_banner_waiting_many({ days });
  }
  if (!bill) return null;
  if (nothingToLock) return m.billing_lock_banner_nothing();
  const { daysLate: days, lockOn } = bill;
  const date = billDay(lockOn);
  if (days === 0) return m.billing_lock_banner_overdue_today({ date });
  if (days === 1) return m.billing_lock_banner_overdue_one({ date });
  return m.billing_lock_banner_overdue_many({ days, date });
}
