import { instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import { LEADER_SWAP_REQUEST_STATUS_OPTIONS } from '../../domain/entities/swap-request';
import { cycleIdSchema, idSchema } from '@/modules/core/api/dtos/id.dto';
import { errorResponseSchema } from '@/shared/api/dtos/error-response.dto';

// The note's maximum length is enforced by the domain (400 naming the limit),
// not here: a schema violation would answer 422.
export const raiseSwapRequestBodySchema = z.object({
  note: z.string().optional(),
});

// No length limit: none was decided; whitespace-only is trimmed to absent by the use case.
export const keepSwapRequestBodySchema = z.object({
  reply: z.string().optional(),
});

export const coverSwapRequestBodySchema = z.object({
  /** Who takes the spot; absent leaves it open ("Só tirar"). */
  replacementVolunteerId: idSchema.optional(),
  /** The message to the requester, as keep's reply. */
  reply: z.string().optional(),
  /** The message to the person who takes the spot. */
  placedMessage: z.string().optional(),
});

/** A cover's 409: a closed request, or the replacement's board rule it breaks. */
export const coverSwapRequestConflictSchema = errorResponseSchema.extend({
  reason: z.enum(['NOT_QUALIFIED', 'DUPLICATE_ASSIGNMENT']).optional(),
});

// Optional, so a bare PUT (body null) still marks.
export const markSwapRequestBodySchema = z
  .object({
    /** Shows the mark to the requester; absent keeps a held mark's choice, a fresh mark starts unshared. */
    shared: z.boolean().optional(),
  })
  .nullish();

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
  /** Only requests reported in this status; both when absent. */
  status: z.enum(LEADER_SWAP_REQUEST_STATUS_OPTIONS).optional(),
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
          /** Null once the Volunteer's Person deleted their account. */
          volunteerName: z.string().nullable(),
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
              /** Null once that leader deleted their account. */
              name: z.string().nullable(),
              isMine: z.boolean(),
              since: instantSchema,
              shared: z.boolean(),
            })
            .optional(),
          earlierKeptAt: instantSchema.optional(),
        }),
      ),
    }),
  ),
});

/** One request in any status: its spot, outcome, who resolved it and the messages. */
export const leaderSwapRequestReadSchema = z.object({
  id: z.string(),
  status: z.enum(['open', 'covered', 'kept', 'withdrawn', 'expired']),
  volunteerName: z.string(),
  eventTitle: z.string(),
  roleName: z.string(),
  sectorName: z.string(),
  shiftId: z.string(),
  roleId: z.string(),
  sectorId: z.string(),
  startsAt: instantSchema,
  endsAt: instantSchema,
  note: z.string().optional(),
  raisedAt: instantSchema,
  /**
   * Who took the spot; a covered request without it left the spot open. Null:
   * a Person who deleted their account took it.
   */
  coveredBy: z.string().nullable().optional(),
  /**
   * Who closed it; absent while open and for an expired request. Null: a
   * Person who deleted their account closed it.
   */
  resolvedBy: z.string().nullable().optional(),
  resolvedAt: instantSchema.optional(),
  /** The leader's message to the requester. */
  reply: z.string().optional(),
  /** The leader's message to the person who took the spot. */
  placedMessage: z.string().optional(),
});
