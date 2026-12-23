import { z } from 'zod';
import type { GracePeriod, ParseGracePeriodInput } from './grace-period.types';

export const MIN_GRACE_PERIOD_DAYS = 15;
export const MAX_GRACE_PERIOD_DAYS = 60;
export const DEFAULT_GRACE_PERIOD_DAYS = MIN_GRACE_PERIOD_DAYS;

const gracePeriodSchema = z
  .number()
  .int()
  .min(MIN_GRACE_PERIOD_DAYS)
  .max(MAX_GRACE_PERIOD_DAYS);

/** The operator's Grace Period in whole days; a missing or wrong one is 15. */
export function parseGracePeriod({
  stored,
}: ParseGracePeriodInput): GracePeriod {
  const parsed = gracePeriodSchema.safeParse(stored);
  if (parsed.success) return { graceDays: parsed.data, isInvalid: false };
  return { graceDays: DEFAULT_GRACE_PERIOD_DAYS, isInvalid: true };
}
