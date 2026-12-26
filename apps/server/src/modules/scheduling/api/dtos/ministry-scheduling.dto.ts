import { MAX_MINISTRY_MINUTES } from '@church/domain-rules/ministry-minutes';
import { instantSchema } from '@lunalabs/time';
import { z } from 'zod';

/** Whole minutes from 0 to 240. */
const minutesSchema = z.number().int().min(0).max(MAX_MINISTRY_MINUTES);

export const ministrySchedulingResponseSchema = z.object({
  state: z.enum(['serving', 'stopping', 'stopped']),
  stopWouldWait: z.boolean(),
  /** While Stopping, what it waits for; null otherwise. */
  stoppingAfter: z
    .object({
      /** When the last Event under way ends. */
      lastEnd: instantSchema,
      /** The Cycles that still have to finish, the first to end first. */
      cycleNames: z.array(z.string()),
    })
    .nullable(),
  prepMinutes: minutesSchema,
  wrapUpMinutes: minutesSchema,
});

export const ministrySchedulingBodySchema = z.object({
  serving: z.boolean().optional(),
  prepMinutes: minutesSchema.optional(),
  wrapUpMinutes: minutesSchema.optional(),
});
