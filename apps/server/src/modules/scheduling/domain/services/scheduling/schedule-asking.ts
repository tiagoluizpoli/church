import { compareCalendarDays } from '@lunalabs/time';
import { deriveScheduleStage } from '../../entities/ministry-participation';
import type {
  CycleAskRefusalInput,
  ScheduleAskingRefusalInput,
  ScheduleAskRefusal,
} from './schedule-asking.types';

/** Only an Open Cycle that has not ended can be asked about; null when this one can. */
export function cycleAskRefusal({
  cycle,
  churchToday,
}: CycleAskRefusalInput): ScheduleAskRefusal | null {
  if (compareCalendarDays({ left: churchToday, right: cycle.endDate }) > 0) {
    return 'past';
  }
  return cycle.state === 'open' ? null : cycle.state;
}

/**
 * A Schedule is still asking while its Cycle can be asked about, it is not at
 * the published stage and it has an ask record; otherwise the first reason,
 * in that order.
 */
export function scheduleAskingRefusal({
  servingStates,
  asked,
  ...cycleInput
}: ScheduleAskingRefusalInput): ScheduleAskRefusal | null {
  const cycleRefusal = cycleAskRefusal(cycleInput);
  if (cycleRefusal) return cycleRefusal;
  if (deriveScheduleStage({ servingStates }) === 'published') {
    return 'published';
  }
  return asked ? null : 'not_asked';
}
