import { z } from 'zod';
import { MAX_MINISTRY_MINUTES } from '../../domain/services/scheduling/ministry-minutes';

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
