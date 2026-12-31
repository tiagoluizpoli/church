import { addMilliseconds, compareInstants } from '@lunalabs/time';
import type { IsNoticeEnoughInput } from './price-notice.types';

/**
 * Days between announcing a price and its taking effect, at least: a constant,
 * not a setting, because the Terms of Use promise it to every Church.
 */
export const PRICE_NOTICE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const NOTICE_MS = PRICE_NOTICE_DAYS * DAY_MS;

/** Whether a price announced at `announcedAt` may take effect at `effectiveFrom`. */
export function isNoticeEnough({
  announcedAt,
  effectiveFrom,
}: IsNoticeEnoughInput): boolean {
  const earliest = addMilliseconds({
    instant: announcedAt,
    milliseconds: NOTICE_MS,
  });
  return compareInstants({ left: effectiveFrom, right: earliest }) >= 0;
}
