import {
  addCalendarMonths,
  type CalendarDay,
  firstOfMonth,
} from '@lunalabs/time';
import type { LockedModulesOffOnInput } from './locked-modules-off.types';
import { isHeldByLock } from '@/modules/core/domain/services/modules/turn-off-plan';

/**
 * The 1st on which the locked Modules are turned off (#1912): next month's,
 * or this month's while its turn-off is due and still waits for a running
 * time block.
 */
export function lockedModulesOffOn({
  modules,
  at,
  today,
}: LockedModulesOffOnInput): CalendarDay {
  const thisMonth = firstOfMonth({ day: today });
  const isDueNow = modules.some(
    (state) =>
      state.isOn &&
      (state.turningOff?.kind === 'automatic' || isHeldByLock({ state, at })),
  );
  return isDueNow
    ? thisMonth
    : addCalendarMonths({ day: thisMonth, months: 1 });
}
