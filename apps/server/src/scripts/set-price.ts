import { isInstant, now, parseInstant } from '@lunalabs/time';
import { SWITCHABLE_MODULES } from '@/main/di/switchable-modules';
import type { IBillingAnnouncements } from '@/modules/billing/domain/contracts/application/billing-announcements';
import { MEMBER_RANGES } from '@/modules/billing/domain/services/pricing/member-range';
import {
  isNoticeEnough,
  PRICE_NOTICE_DAYS,
} from '@/modules/billing/domain/services/pricing/price-notice';

export interface SetPriceInput {
  billing: IBillingAnnouncements;
  module: string;
  range: string;
  reais: string;
  /** A UTC instant, `yyyy-MM-ddTHH:mm:ssZ`. */
  effectiveFrom: string;
  /** The Platform Operator's User, for the Operator Action. */
  operatorId: string;
  /** Already checked by the operator script. */
  reason: string;
}

const WHOLE_NUMBER = /^\d+$/;

/**
 * Adds a row to the Price Table: a paid Module's price for one Member Range,
 * in whole reais, tax included, from an instant at least 30 days away. A row
 * is never edited. Every Church with the Module on in that Range is told, by
 * its Owner and Finance, what it pays from which Bill. Answers how many.
 */
export async function setPrice({
  billing,
  module,
  range,
  reais,
  effectiveFrom,
  operatorId,
  reason,
}: SetPriceInput): Promise<number> {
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
  return await billing.announcePrice({
    module,
    memberRange,
    priceReais,
    effectiveFrom: effective,
    announcedAt,
    operatorId,
    reason,
  });
}
