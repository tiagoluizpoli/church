import { instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import { CHURCH_ACCESS_LEVEL_OPTIONS } from '../../domain/authority/types';
import type { PersonDetailResult } from '../../domain/contracts/application/people-list-manager';
import { MINISTRY_ACCESS_LEVEL_OPTIONS } from '../../domain/entities/ministry-membership';
import {
  NO_MINISTRY_FILTER,
  PEOPLE_ACCESS_OPTIONS,
} from '../../domain/entities/people-list-item';
import { decodePeopleListCursor } from '../../domain/people-list-cursor';
import { idSchema, ministryIdSchema } from './id.dto';
import { errorResponseSchema } from '@/shared/api/dtos/error-response.dto';
import { RefusalError } from '@/shared/api/utils/refusal-error';

export const peopleListResponseSchema = z.object({
  items: z.array(
    z.object({
      /** Church Membership id: opaque, not a Volunteer or User id. */
      id: z.string(),
      name: z.string(),
      email: z.string(),
      isAdmin: z.boolean(),
      ministries: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          ministryAccessLevel: z.enum(MINISTRY_ACCESS_LEVEL_OPTIONS),
        }),
      ),
    }),
  ),
  nextCursor: z.string().optional(),
  counts: z
    .object({
      total: z.number().int(),
      admins: z.number().int(),
      leaders: z.number().int(),
      volunteers: z.number().int(),
      withoutMinistry: z.number().int(),
    })
    .describe(
      "Members in the caller's scope, ignoring the filters and the cursor. Admins, leaders and volunteers are counted independently and overlap (a person can be in several), so never sum or stack them into one 100% bar.",
    ),
  /** Pickers limited to the Ministries the caller may see. */
  options: z.object({
    ministries: z.array(z.object({ id: z.string(), name: z.string() })),
  }),
});

/** Strict: an unknown key, such as the removed `withoutMinistry` flag, is a validation error. */
export const peopleListQuerystringSchema = z.strictObject({
  search: z.string().trim().min(1).max(254).optional(),
  /** A Ministry id, or `none` for the members in no visible Ministry. */
  ministryId: z
    .union([z.literal(NO_MINISTRY_FILTER), ministryIdSchema])
    .optional(),
  access: z.enum(PEOPLE_ACCESS_OPTIONS).optional(),
  cursor: z
    .string()
    .refine((cursor) => decodePeopleListCursor({ cursor }) !== undefined, {
      message: 'Invalid cursor',
    })
    .optional(),
});

export const personParamsSchema = z.object({ memberId: z.string().min(1) });

const personDetailRoleSchema = z.object({
  id: z.string(),
  name: z.string(),
  archived: z.boolean(),
});

export const personDetailResponseSchema = z.object({
  /** Church Membership id: opaque, not a Volunteer or User id. */
  id: z.string(),
  name: z.string(),
  email: z.string(),
  ministries: z.array(
    z.object({
      membershipId: z.string(),
      ministryId: z.string(),
      ministryName: z.string(),
      ministryAccessLevel: z.enum(MINISTRY_ACCESS_LEVEL_OPTIONS),
      /** A leader with no other active leader here; demoting or removing leaves the Ministry leaderless. */
      isLastLeader: z.boolean(),
      roles: z.array(personDetailRoleSchema),
      /** Gatekeeper-derived hint for the Edit Roles action; the mutation authorizes on its own. */
      canEditRoles: z.boolean(),
      /** Gatekeeper-derived hint for Remove from Ministry; the mutation authorizes on its own. */
      canEndMembership: z.boolean(),
      /** Same, for Make leader / Make volunteer. */
      canChangeMinistryAccess: z.boolean(),
    }),
  ),
  /** Active Ministries the caller may add this person to (scope-limited), by name then id. */
  addableMinistries: z.array(z.object({ id: z.string(), name: z.string() })),
  /** Active Volunteer profile in another Church, which is never named; only they can transfer. */
  volunteersInAnotherChurch: z.boolean(),
  /** Presentation hints; false grants nothing and true is never trusted back. */
  canChangeChurchAccess: z.boolean(),
  /** ChurchAdmin only; absent for Ministry leaders. */
  churchAccess: z
    .object({
      accessLevel: z.enum(['member', 'admin']),
      /** The Church's Owner, who reads as `admin` and whose Church access nobody changes. */
      isOwner: z.boolean(),
      /** The member is the caller; demoting them ends the caller's own administration. */
      isSelf: z.boolean(),
    })
    .optional(),
});

export const churchAccessChangeBodySchema = z.object({
  accessLevel: z.enum(CHURCH_ACCESS_LEVEL_OPTIONS),
});

export const churchAccessChangeResponseSchema = z.object({
  memberId: z.string(),
  accessLevel: z.enum(CHURCH_ACCESS_LEVEL_OPTIONS),
  /** False when the member already had the requested access; nothing was written. */
  changed: z.boolean(),
});

/** Any name: one these operations don't give is refused, not invalid. */
const ACCESS_ROLE_NAME_MAX_LENGTH = 64;

export const accessRoleChangeBodySchema = z.object({
  role: z.string().min(1).max(ACCESS_ROLE_NAME_MAX_LENGTH),
  /** Null for a Church-wide role, the only kind taken today. */
  ministryId: ministryIdSchema.nullable(),
});

export const accessRoleChangeResponseSchema = z.object({
  memberId: z.string(),
  role: z.string(),
  ministryId: z.string().nullable(),
  /** False when the person already held it, or didn't: nothing was written. */
  changed: z.boolean(),
});

export const ministryMembershipParamsSchema = z.object({
  memberId: z.string().min(1),
  membershipId: idSchema,
});

/** The remover's optional note; blank after trimming means none. */
export const endMinistryMembershipBodySchema = z
  .object({ message: z.string().trim().max(500).optional() })
  // A DELETE without a body arrives as null.
  .nullish();

/** Far above any Ministry's Role catalog; only bounds the request. */
const MAX_ROLE_IDS_PER_REQUEST = 200;

export const setMinistryRolesBodySchema = z.object({
  /** The complete set; omitted Roles are removed. */
  roleIds: z.array(idSchema).max(MAX_ROLE_IDS_PER_REQUEST),
});

export const changeMinistryAccessBodySchema = z.object({
  accessLevel: z.enum(MINISTRY_ACCESS_LEVEL_OPTIONS),
  /** The complete replacement set; omitted keeps the held Roles. */
  roleIds: z.array(idSchema).max(MAX_ROLE_IDS_PER_REQUEST).optional(),
});

export const ministryMembershipChangeResponseSchema = z.object({
  memberId: z.string(),
  membershipId: z.string(),
  ministryAccessLevel: z.enum(MINISTRY_ACCESS_LEVEL_OPTIONS),
  roles: z.array(personDetailRoleSchema),
  /** False when the membership already matched; nothing was written. */
  changed: z.boolean(),
});

export const endMinistryMembershipResponseSchema = z.object({
  memberId: z.string(),
  membershipId: z.string(),
  status: z.literal('inactive'),
  leftAt: instantSchema,
  changed: z.literal(true),
});

export const upcomingAssignmentSchema = z.object({
  assignmentId: z.string(),
  eventId: z.string(),
  eventTitle: z.string(),
  eventTimeBlockId: z.string(),
  shiftId: z.string(),
  shiftStart: instantSchema,
  shiftEnd: instantSchema,
  roleId: z.string(),
  roleName: z.string(),
  sectorId: z.string(),
  sectorName: z.string(),
  ministryId: z.string(),
  cycleId: z.string(),
});

/** A 409 for upcoming Assignments: the localized envelope plus every blocking one. */
export const upcomingAssignmentsResponseSchema = errorResponseSchema.extend({
  assignments: z.array(upcomingAssignmentSchema),
});

/** A People manager outcome: a refused or hidden target, or the applied change. */
type MembershipOutcome<Applied extends { kind: 'applied' }> =
  | { kind: 'forbidden' }
  | { kind: 'not-found' }
  | Applied;

export const membershipOutcomeMapper = {
  /** Throws the shared refusals and answers the applied change without its `kind`. */
  toResponse<Applied extends { kind: 'applied' }>(
    outcome: MembershipOutcome<Applied>,
  ): Omit<Applied, 'kind'> {
    if (outcome.kind === 'forbidden') {
      throw new RefusalError({ code: 'FORBIDDEN' });
    }
    if (outcome.kind === 'not-found') {
      throw new RefusalError({ code: 'NOT_FOUND' });
    }
    const { kind: _applied, ...result } = outcome;
    return result;
  },
};

export const personDetailMapper = {
  /** The person with the caller's capabilities over them, flattened. */
  toResponse({ person, ...capabilities }: PersonDetailResult) {
    return { ...person, ...capabilities };
  },
};
