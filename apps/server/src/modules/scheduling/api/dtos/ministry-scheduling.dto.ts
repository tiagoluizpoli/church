import { MAX_MINISTRY_MINUTES } from '@church/domain-rules/ministry-minutes';
import { z } from 'zod';

/** Whole minutes from 0 to 240. */
const minutesSchema = z.number().int().min(0).max(MAX_MINISTRY_MINUTES);

export const ministrySchedulingResponseSchema = z.object({
  state: z.enum(['serving', 'stopping', 'stopped']),
  stopWouldWait: z.boolean(),
  prepMinutes: minutesSchema,
  wrapUpMinutes: minutesSchema,
});

export const ministrySchedulingBodySchema = z.object({
  serving: z.boolean().optional(),
  prepMinutes: minutesSchema.optional(),
  wrapUpMinutes: minutesSchema.optional(),
});
