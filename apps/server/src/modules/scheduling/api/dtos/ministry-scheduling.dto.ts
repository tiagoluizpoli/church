import { MAX_MINISTRY_MINUTES } from '@church/domain-rules/ministry-minutes';
import { instantSchema } from '@lunalabs/time';
import { z } from 'zod';

/** Whole minutes from 0 to 240. */
const minutesSchema = z.number().int().min(0).max(MAX_MINISTRY_MINUTES);

/** The work under way a stop waits for. */
const stoppingAfterSchema = z.object({
  /** When the last Event under way ends. */
  lastEnd: instantSchema,
  /** The Cycles that still have to finish, the first to end first. */
  cycleNames: z.array(z.string()),
});

export const ministrySchedulingResponseSchema = z.object({
  state: z.enum(['serving', 'stopping', 'stopped']),
  stopWouldWait: z.boolean(),
  /**
   * What a stop asked for now would wait for, only for a caller who may switch
   * it; null for everyone else, and when it would stop at once.
   */
  stopWouldEndAfter: stoppingAfterSchema.nullable(),
  /** While Stopping, what it waits for; null otherwise. */
  stoppingAfter: stoppingAfterSchema.nullable(),
  prepMinutes: minutesSchema,
  wrapUpMinutes: minutesSchema,
});

export const ministrySchedulingBodySchema = z.object({
  serving: z.boolean().optional(),
  prepMinutes: minutesSchema.optional(),
  wrapUpMinutes: minutesSchema.optional(),
});
