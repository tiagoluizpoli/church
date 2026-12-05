import { instantSchema } from '@church/time';
import { z } from 'zod';
import { cycleIdSchema, idSchema } from './id.dto';

// The note's maximum length is enforced by the domain (400 naming the limit),
// not here: a schema violation would answer 422.
export const raiseSwapRequestBodySchema = z.object({
  note: z.string().optional(),
});

// No length limit: none was decided; whitespace-only is trimmed to absent by the use case.
export const keepSwapRequestBodySchema = z.object({
  reply: z.string().optional(),
});

export const undoSwapRequestBodySchema = z.object({
  undoKey: idSchema,
});

export const swapRequestResponseSchema = z.object({
  id: z.string(),
  assignmentId: z.string(),
  status: z.enum(['open', 'covered', 'kept', 'withdrawn', 'expired']),
  note: z.string().optional(),
  raisedAt: instantSchema,
});

export const leaderSwapRequestsQuerySchema = z.object({
  cycleId: cycleIdSchema.optional(),
});

export const leaderSwapRequestsResponseSchema = z.object({
  schedules: z.array(
    z.object({
      cycleId: z.string(),
      openCount: z.number().int().nonnegative(),
      requests: z.array(
        z.object({
          id: z.string(),
          assignmentId: z.string(),
          volunteerName: z.string(),
          eventTitle: z.string(),
          roleName: z.string(),
          sectorName: z.string(),
          startsAt: instantSchema,
          endsAt: instantSchema,
          note: z.string().optional(),
          raisedAt: instantSchema,
          status: z.enum(['open', 'expired']),
          looking: z
            .object({
              name: z.string(),
              isMine: z.boolean(),
              since: instantSchema,
            })
            .optional(),
          earlierKeptAt: instantSchema.optional(),
        }),
      ),
    }),
  ),
});
