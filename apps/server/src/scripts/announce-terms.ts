import { isInstant, now, parseInstant } from '@lunalabs/time';
import type { IBillingAnnouncements } from '@/modules/billing/domain/contracts/application/billing-announcements';
import {
  isNoticeEnough,
  PRICE_NOTICE_DAYS,
} from '@/modules/billing/domain/services/pricing/price-notice';

export interface AnnounceTermsCommandInput {
  billing: IBillingAnnouncements;
  version: string;
  /** A UTC instant, `yyyy-MM-ddTHH:mm:ssZ`. */
  effectiveFrom: string;
  /** The Platform Operator's User, for the Operator Action. */
  operatorId: string;
  /** Already checked by the operator script. */
  reason: string;
}

/** A version's name, as the Terms page's address and Módulos show it. */
const VERSION = /^[A-Za-z0-9][A-Za-z0-9.-]{0,31}$/;

/**
 * Announces a Terms of Use version effective at least 30 days from now, the
 * same notice as a price (spec #1550, section 7): it tells the Owner of every
 * Church, by bell and email. Its text is a page in the
 * web app, added with it. Answers how many Churches were told.
 */
export async function announceTerms({
  billing,
  version,
  effectiveFrom,
  operatorId,
  reason,
}: AnnounceTermsCommandInput): Promise<number> {
  if (!VERSION.test(version)) {
    throw new Error(
      '--version must be up to 32 letters, digits, dots or hyphens, such as 2.',
    );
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
  const outcome = await billing.announceTerms({
    version,
    effectiveFrom: effective,
    announcedAt,
    operatorId,
    reason,
  });
  if (outcome.kind === 'version-taken') {
    throw new Error(`Terms version ${version} exists already.`);
  }
  return outcome.churches;
}
