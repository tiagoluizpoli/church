import { z } from 'zod';

const MAX_MINUTES = 240;

/** Whole minutes from 0 to 240. */
const minutesSchema = z.number().int().min(0).max(MAX_MINUTES);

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
