import { parseTimeOfDay, toTimeOfDay } from '@lunalabs/time';
import type { IsBillNoticeTimeInput } from './bill-notice-hours.types';

/** A notice about a Bill waits for this time in the Church's time zone (#2007). */
const BILL_NOTICES_FROM = parseTimeOfDay({ value: '08:00' });

/**
 * Whether a notice that a day's start makes due may go now: from 08:00 to the
 * day's end. Only the telling waits; the day it belongs to, and every date
 * worked out from it, stay as they are.
 */
export function isBillNoticeTime({
  instant,
  timeZone,
}: IsBillNoticeTimeInput): boolean {
  return toTimeOfDay({ instant, timeZone }) >= BILL_NOTICES_FROM;
}
