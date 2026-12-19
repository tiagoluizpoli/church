import { z } from 'zod';
import type { ParseWaitHoursInput, WaitHours } from './wait-hours.types';

export const HOUR_MS = 60 * 60 * 1000;
// At most a year.
const waitHoursSchema = z.number().int().min(1).max(8760);

/** The operator's wait in whole hours; a missing or wrong one is the default, never "no wait". */
export function parseWaitHours({
  stored,
  defaultHours,
}: ParseWaitHoursInput): WaitHours {
  const parsed = waitHoursSchema.safeParse(stored);
  if (parsed.success) return { waitHours: parsed.data, isInvalid: false };
  return { waitHours: defaultHours, isInvalid: stored !== undefined };
}
