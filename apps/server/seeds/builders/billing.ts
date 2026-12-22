import { appConfig } from '@church/app-config';
import { moduleTrial } from '@church/db';
import {
  type CalendarDay,
  now,
  parseTimeOfDay,
  toDate,
  toDateColumn,
  today,
  toInstant,
} from '@lunalabs/time';
import type { SeedWriter } from '../recipe';
import { trialDaysOf } from '@/modules/billing/domain/services/trial/trial-days';

export interface BuildSchedulingTrialInput {
  db: SeedWriter;
  churchId: string;
  timezone: string;
  /** The seed's base date; omitted, today in the Church's time zone. */
  startDay?: CalendarDay;
}

/**
 * Volunteer Scheduling's Trial, as its first turn-on starts it (spec #1550):
 * every seeded Church has Scheduling on, and no Module is on without its Trial.
 * It starts at 00:00 on the seed's base date, so a reload writes it again alike.
 */
export async function buildSchedulingTrial({
  db,
  churchId,
  timezone,
  startDay = today({ instant: now(), timeZone: timezone }),
}: BuildSchedulingTrialInput): Promise<void> {
  const startedAt = toInstant({
    day: startDay,
    time: parseTimeOfDay({ value: '00:00' }),
    timeZone: timezone,
  });
  const { lastDay, chargeableFrom } = trialDaysOf({
    startedAt,
    timeZone: timezone,
    trialDays: appConfig.billing.trialDays,
  });
  await db.insert(moduleTrial).values({
    churchId,
    module: 'scheduling',
    startedAt: toDate({ instant: startedAt }),
    lastDay: toDateColumn({ day: lastDay }),
    chargeableFrom: toDateColumn({ day: chargeableFrom }),
  });
}
