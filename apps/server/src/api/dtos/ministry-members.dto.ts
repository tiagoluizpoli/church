import { z } from 'zod';
import { MINISTRY_ACCESS_LEVEL_OPTIONS } from '../../domain/entities/ministry-membership';
import { decodeMinistryCandidatesCursor } from '../../domain/ministry-candidates-cursor';
import { decodeMinistryMembersCursor } from '../../domain/ministry-members-cursor';
import { idSchema, ministryParamsSchema, roleIdSchema } from './id.dto';
import { undoWindowResponseSchema } from './undo-window.dto';

const memberRoleSchema = z.object({
  id: z.string(),
  name: z.string(),
  archived: z.boolean(),
});

export const ministryMembersQuerystringSchema = z.object({
  search: z.string().trim().min(1).max(254).optional(),
  level: z.enum(MINISTRY_ACCESS_LEVEL_OPTIONS).optional(),
  roleId: roleIdSchema.optional(),
  cursor: z
    .string()
    .refine((cursor) => decodeMinistryMembersCursor({ cursor }) !== undefined, {
      message: 'Invalid cursor',
    })
    .optional(),
});

export const ministryMembersResponseSchema = z.object({
  items: z.array(
    z.object({
      /** Church Membership id: opaque, the person page's id. */
      id: z.string(),
      name: z.string(),
      email: z.string(),
      /** The row is the caller. */
      isSelf: z.boolean(),
      ministryAccessLevel: z.enum(MINISTRY_ACCESS_LEVEL_OPTIONS),
      /** The membership's Roles in this Ministry, ordered by name then id. */
      roles: z.array(memberRoleSchema),
    }),
  ),
  nextCursor: z.string().optional(),
  counts: z
    .object({
      total: z.number().int(),
      leaders: z.number().int(),
      volunteers: z.number().int(),
    })
    .describe(
      "The Ministry's active members, ignoring the filters and the cursor, so every page repeats the same values. Leaders and volunteers add up to the total.",
    ),
});

/** Far above any Ministry's Role catalog; only bounds the request. */
const MAX_ROLE_IDS_PER_REQUEST = 200;

export const addMinistryMemberBodySchema = z
  .object({
    /** The Church Membership id of the person to add. */
    memberId: z.string().min(1),
    ministryAccessLevel: z.enum(MINISTRY_ACCESS_LEVEL_OPTIONS),
    /** Active Roles of this Ministry; at least one at `volunteer` level. */
    roleIds: z.array(roleIdSchema).max(MAX_ROLE_IDS_PER_REQUEST),
  })
  .refine(
    ({ ministryAccessLevel, roleIds }) =>
      ministryAccessLevel === 'leader' || roleIds.length > 0,
    { message: 'A volunteer needs at least one Role', path: ['roleIds'] },
  );

export const addMinistryMemberResponseSchema = z.object({
  memberId: z.string(),
  /** The fresh Ministry Membership. */
  membershipId: z.string(),
  ministry: z.object({ id: z.string(), name: z.string() }),
  ministryAccessLevel: z.enum(MINISTRY_ACCESS_LEVEL_OPTIONS),
  /** Ordered by name then id. */
  roles: z.array(memberRoleSchema),
  notificationPending: z
    .boolean()
    .describe(
      'Whether the person added gets a Notification: false when the caller added themselves.',
    ),
  undoWindow: undoWindowResponseSchema
    .nullable()
    .describe(
      'An add by someone else: until `endsAt` the caller may undo it (Desfazer) and the Notification is held. Null for a self-add, which has nothing to undo.',
    ),
});

export const undoMinistryMemberAddBodySchema = z.object({
  /** The `undoKey` of the add's `undoWindow`. */
  undoKey: idSchema,
});

export const ministryMembershipParamsSchema = ministryParamsSchema.extend({
  membershipId: idSchema,
});

export const ministryCandidatesQuerystringSchema = z.object({
  search: z.string().trim().min(1).max(254).optional(),
  cursor: z
    .string()
    .refine(
      (cursor) => decodeMinistryCandidatesCursor({ cursor }) !== undefined,
      { message: 'Invalid cursor' },
    )
    .optional(),
});

export const ministryCandidatesResponseSchema = z.object({
  items: z.array(
    z.object({
      /** Church Membership id. */
      id: z.string(),
      name: z.string(),
      email: z.string(),
      /** The row is the caller. */
      isSelf: z.boolean(),
      /** Holds an active Volunteer profile in another Church, never named: cannot be added. */
      volunteersInAnotherChurch: z.boolean(),
    }),
  ),
  nextCursor: z.string().optional(),
  hasCandidates: z
    .boolean()
    .describe(
      'Whether anyone at all could be added, ignoring the search and cursor, so an empty page tells "no match" from "everyone is already here".',
    ),
});
