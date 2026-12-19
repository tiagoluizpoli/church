import { z } from 'zod';
import type { ParseWaitHoursInput, WaitHours } from './wait-hours.types';

export const HOUR_MS = 60 * 60 * 1000;
/** A year. */
export const MAX_WAIT_HOURS = 8760;
const waitHoursSchema = z.number().int().min(1).max(MAX_WAIT_HOURS);

/** The operator's wait in whole hours; a missing or wrong one is the default, never "no wait". */
export function parseWaitHours({
  stored,
  defaultHours,
}: ParseWaitHoursInput): WaitHours {
  const parsed = waitHoursSchema.safeParse(stored);
  if (parsed.success) return { waitHours: parsed.data, isInvalid: false };
  return { waitHours: defaultHours, isInvalid: stored !== undefined };
}
