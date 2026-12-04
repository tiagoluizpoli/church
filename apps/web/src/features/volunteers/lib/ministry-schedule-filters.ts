import { z } from 'zod';

export const MINISTRY_SCHEDULE_SEARCH_MAX_LENGTH = 200;

/** The full schedule's filters live in the URL; a malformed value is dropped, not an error. */
export const ministryScheduleSearchSchema = z.object({
  /** The Assignment the Volunteer came from, for the way back. */
  from: z.uuid().optional().catch(undefined),
  eventId: z.uuid().optional().catch(undefined),
  sectorId: z.uuid().optional().catch(undefined),
  mine: z.literal(true).optional().catch(undefined),
  search: z
    .string()
    .trim()
    .min(1)
    .max(MINISTRY_SCHEDULE_SEARCH_MAX_LENGTH)
    .optional()
    .catch(undefined),
});
