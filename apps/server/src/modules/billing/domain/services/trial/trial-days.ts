import { addCalendarDays, compareCalendarDays, today } from '@lunalabs/time';
import type {
  ChargeableFromOnTurnOnInput,
  TrialDays,
  TrialDaysOfInput,
} from './trial-days.types';

/**
 * A Trial covers its start day and `trialDays - 1` more in the Church's time
 * zone; the Module costs money from the day after (spec #1550, section 4).
 */
export function trialDaysOf({
  startedAt,
  timeZone,
  trialDays,
}: TrialDaysOfInput): TrialDays {
  const start = today({ instant: startedAt, timeZone });
  return {
    lastDay: addCalendarDays({ day: start, days: trialDays - 1 }),
    chargeableFrom: addCalendarDays({ day: start, days: trialDays }),
  };
}

/**
 * When a Module turned on again costs money from: unchanged inside its Trial,
 * the turn-on's day once the Trial is used. The Trial never restarts.
 */
export function chargeableFromOnTurnOn({
  trial: { lastDay, chargeableFrom },
  at,
  timeZone,
}: ChargeableFromOnTurnOnInput) {
  const day = today({ instant: at, timeZone });
  return compareCalendarDays({ left: day, right: lastDay }) > 0
    ? day
    : chargeableFrom;
}
