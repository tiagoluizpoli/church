import { z } from 'zod';
import { MINISTRY_ACCESS_LEVEL_OPTIONS } from '../../domain/entities/ministry-membership';
import { decodeMinistryMembersCursor } from '../../domain/ministry-members-cursor';
import { roleIdSchema } from './id.dto';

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
      roles: z.array(
        z.object({ id: z.string(), name: z.string(), archived: z.boolean() }),
      ),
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
