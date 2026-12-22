import { priceTable, type TenancyWriter } from '@church/db';
import { isInstant, now, parseInstant, toDate } from '@lunalabs/time';
import { SWITCHABLE_MODULES } from '@/main/di/switchable-modules';
import { MEMBER_RANGES } from '@/modules/billing/domain/services/pricing/member-range';
import {
  isNoticeEnough,
  PRICE_NOTICE_DAYS,
} from '@/modules/billing/domain/services/pricing/price-notice';

export interface SetPriceInput {
  db: TenancyWriter;
  module: string;
  range: string;
  reais: string;
  /** A UTC instant, `yyyy-MM-ddTHH:mm:ssZ`. */
  effectiveFrom: string;
}

const WHOLE_NUMBER = /^\d+$/;

/**
 * Adds a row to the Price Table: a paid Module's price for one Member Range,
 * in whole reais, tax included, from an instant at least 30 days away. A row
 * is never edited. The price-change Notification comes with ticket #1766.
 */
export async function setPrice({
  db,
  module,
  range,
  reais,
  effectiveFrom,
}: SetPriceInput): Promise<void> {
  if (!SWITCHABLE_MODULES.includes(module)) {
    throw new Error(
      `--module must be a paid Module: ${SWITCHABLE_MODULES.join(', ')}.`,
    );
  }
  const memberRange = Number(range);
  if (
    !WHOLE_NUMBER.test(range) ||
    !MEMBER_RANGES.some(({ position }) => position === memberRange)
  ) {
    throw new Error(`--range must be from 1 to ${MEMBER_RANGES.length}.`);
  }
  const priceReais = Number(reais);
  if (!WHOLE_NUMBER.test(reais) || priceReais <= 0) {
    throw new Error('--reais must be a whole number of reais above 0.');
  }
  if (!isInstant({ value: effectiveFrom })) {
    throw new Error(
      '--effective-from must be a UTC instant, such as 2027-02-01T03:00:00Z.',
    );
  }
  const announcedAt = now();
  const effective = parseInstant({ value: effectiveFrom });
  if (!isNoticeEnough({ announcedAt, effectiveFrom: effective })) {
    throw new Error(
      `--effective-from must be at least ${PRICE_NOTICE_DAYS} days from now.`,
    );
  }
  await db.insert(priceTable).values({
    module,
    memberRange,
    priceReais,
    effectiveFrom: toDate({ instant: effective }),
    announcedAt: toDate({ instant: announcedAt }),
  });
}
