import { appConfig } from '@church/app-config';
import {
  churchModule,
  moduleTrial,
  termsAcceptance,
  termsVersion,
} from '@church/db';
import {
  type CalendarDay,
  now,
  parseInstant,
  parseTimeOfDay,
  toDate,
  toDateColumn,
  today,
  toInstant,
} from '@lunalabs/time';
import { sql } from 'drizzle-orm';
import type { SeedWriter } from '../recipe';
import { trialDaysOf } from '@/modules/billing/domain/services/trial/trial-days';

/**
 * The provisional Terms of Use, as migration 0124 writes them. A seed writes
 * them where no migration did (a test database is emptied before each test),
 * effective before every test clock.
 */
export const PROVISIONAL_TERMS = {
  version: '1',
  effectiveFrom: toDate({
    instant: parseInstant({ value: '2026-01-01T00:00:00.000Z' }),
  }),
};

export interface EnsureProvisionalTermsInput {
  db: SeedWriter;
}

/** The provisional Terms version, where no migration wrote it; else nothing. */
export async function ensureProvisionalTerms({
  db,
}: EnsureProvisionalTermsInput): Promise<void> {
  const { version, effectiveFrom } = PROVISIONAL_TERMS;
  await db
    .insert(termsVersion)
    .values({ version, announcedAt: effectiveFrom, effectiveFrom })
    .onConflictDoNothing();
}

export interface BuildSchedulingOnInput {
  db: SeedWriter;
  churchId: string;
  timezone: string;
  /** The seed's base date; omitted, today in the Church's time zone. */
  startDay?: CalendarDay;
}

/**
 * Volunteer Scheduling on, as its Owner turns it on (spec #1550): a new Church
 * starts with no paid Module, and every seeded Church has Scheduling on, with
 * the provisional Terms accepted and its Trial. Both start at 00:00 on the
 * seed's base date, so a reload writes them again alike. Nobody is named as
 * accepting: the Church may have no Owner yet.
 */
export async function buildSchedulingOn({
  db,
  churchId,
  timezone,
  startDay = today({ instant: now(), timeZone: timezone }),
}: BuildSchedulingOnInput): Promise<void> {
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
  await ensureProvisionalTerms({ db });
  const { version } = PROVISIONAL_TERMS;
  await db.insert(churchModule).values({
    churchId,
    module: 'scheduling',
    isOn: true,
    changedAt: sql`now()`,
  });
  const startedAtDate = toDate({ instant: startedAt });
  await db
    .insert(termsAcceptance)
    .values({ churchId, version, acceptedAt: startedAtDate });
  await db.insert(moduleTrial).values({
    churchId,
    module: 'scheduling',
    startedAt: startedAtDate,
    lastDay: toDateColumn({ day: lastDay }),
    chargeableFrom: toDateColumn({ day: chargeableFrom }),
  });
}
