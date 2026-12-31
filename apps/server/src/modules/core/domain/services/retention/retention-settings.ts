import { z } from 'zod';
import type {
  ParseRetentionSettingInput,
  RetentionPause,
  RetentionPeriod,
} from './retention-settings.types';

export const MIN_RETENTION_MONTHS = 12;
export const MAX_RETENTION_MONTHS = 60;
export const DEFAULT_RETENTION_MONTHS = MIN_RETENTION_MONTHS;

const retentionMonthsSchema = z
  .number()
  .int()
  .min(MIN_RETENTION_MONTHS)
  .max(MAX_RETENTION_MONTHS);

/** `module_retention_months`: a missing or wrong one is 12, and is reported. */
export function parseRetentionMonths({
  stored,
}: ParseRetentionSettingInput): RetentionPeriod {
  const parsed = retentionMonthsSchema.safeParse(stored);
  if (parsed.success) return { months: parsed.data, isInvalid: false };
  return { months: DEFAULT_RETENTION_MONTHS, isInvalid: true };
}

/**
 * `module_retention_paused`: missing or `false` is not paused, `true` is.
 * Anything else can't be read, and is paused: deleting by mistake is the
 * one thing that can't be undone.
 */
export function parseRetentionPaused({
  stored,
}: ParseRetentionSettingInput): RetentionPause {
  if (stored === undefined || stored === false) {
    return { paused: false, isUnreadable: false };
  }
  return { paused: true, isUnreadable: stored !== true };
}
