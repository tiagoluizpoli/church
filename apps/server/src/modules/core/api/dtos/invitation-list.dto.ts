import { fromDate, instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import {
  INVITATION_DISPLAY_STATUS_OPTIONS,
  INVITATION_EMAIL_STATE_OPTIONS,
  INVITATION_INVITED_AS_OPTIONS,
  INVITATION_LIST_KIND_OPTIONS,
  INVITATION_LIST_STATUS_OPTIONS,
  type InvitationDisplayStatus,
  type InvitationListPage,
  type InvitationListStatus,
  type InvitationWithStatus,
} from '../../domain/entities/invitation-list-item';
import { MINISTRY_ACCESS_LEVEL_OPTIONS } from '../../domain/entities/ministry-membership';
import { decodeInvitationListCursor } from '../../domain/invitation-list-cursor';
import { ministryIdSchema } from './id.dto';

/** A person a row names: both null once they deleted their account (spec #1545). */
const personRefSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
});

export const invitationListItemResponseSchema = z.object({
  /** With `id`, the stable tagged row identity: a Ministry offer and a Church grant never collide. */
  kind: z.enum(INVITATION_LIST_KIND_OPTIONS),
  id: z.string(),
  /** Admin callers only: the Church Invitation this row is, or is paired with. */
  churchInvitationId: z.string().optional(),
  ministryId: z.string().optional(),
  ministryName: z.string().optional(),
  email: z.string(),
  /** Admin callers only: the Church-wide grant this offer carries. */
  churchAccessLevel: z.literal('admin').optional(),
  ministryAccessLevel: z.enum(MINISTRY_ACCESS_LEVEL_OPTIONS).optional(),
  roles: z.array(z.object({ id: z.string(), name: z.string() })),
  /** Both null once the sender deleted their account. */
  invitedBy: personRefSchema,
  createdAt: instantSchema,
  expiresAt: instantSchema,
  /** The stored lifecycle state; an expired offer is still `pending`. */
  status: z.enum(['pending', 'accepted', 'rejected', 'canceled']),
  /** Derived at read time against the clock; never persisted. */
  displayStatus: z.enum(INVITATION_LIST_STATUS_OPTIONS),
  /** Closed offers only; each field appears only when actually recorded. */
  closure: z
    .object({
      /** Both null once whoever closed it deleted their account. */
      actor: personRefSchema.optional(),
      at: instantSchema.optional(),
      reason: z.string().optional(),
    })
    .optional(),
  emailDelivery: z.object({
    state: z.enum(INVITATION_EMAIL_STATE_OPTIONS),
    /** Set only when the sender confirmed the email. */
    sentAt: instantSchema.optional(),
  }),
  /** The latest email actually sent for this offer, even if a later attempt failed; null when unknown. */
  lastSentAt: instantSchema.nullable(),
  /** That latest sent email, when it was a resend rather than the first email; absent if never resent. */
  lastResentAt: instantSchema.optional(),
  /** Server-derived: the caller may resend this stored-pending offer, expired included. */
  canResend: z.boolean(),
  /** Server-derived: the caller may revoke this stored-pending offer, expired included. */
  canRevoke: z.boolean(),
});
export type InvitationListItemResponse = z.infer<
  typeof invitationListItemResponseSchema
>;

export const invitationListResponseSchema = z.object({
  items: z.array(invitationListItemResponseSchema),
  nextCursor: z.string().optional(),
  /** Offers per status in the caller's scope, ignoring the filters and the cursor; Pending excludes expired ones. */
  counts: z.object({
    pending: z.number().int(),
    expired: z.number().int(),
    closed: z.number().int(),
  }),
  /** Pickers limited to what the caller's authority reaches. */
  options: z.object({
    ministries: z.array(z.object({ id: z.string(), name: z.string() })),
    invitedAs: z.array(z.enum(INVITATION_INVITED_AS_OPTIONS)),
  }),
});

export const invitationListQuerystringSchema = z.object({
  /** Comma-separated display words, e.g. `pending,expired,closed`; each once is enough. */
  status: z
    .string()
    .default('pending,expired')
    .transform((value) => value.split(','))
    .pipe(z.array(z.enum(INVITATION_LIST_STATUS_OPTIONS)).min(1))
    .transform((statuses) => [...new Set(statuses)]),
  ministryId: ministryIdSchema.optional(),
  invitedAs: z.enum(INVITATION_INVITED_AS_OPTIONS).optional(),
  email: z.string().trim().min(1).max(254).optional(),
  cursor: z
    .string()
    .refine((cursor) => decodeInvitationListCursor({ cursor }) !== undefined, {
      message: 'Invalid cursor',
    })
    .optional(),
});

/** One invitation, addressed by its tagged row identity. */
export const invitationReadParamsSchema = z.object({
  kind: z.enum(INVITATION_LIST_KIND_OPTIONS),
  id: z.string().min(1),
});

/** Wire form of a list row or of one invitation; each keeps its own status words. */
function toItemResponse<
  S extends InvitationDisplayStatus | InvitationListStatus,
>(item: InvitationWithStatus<S>) {
  const {
    createdAt,
    expiresAt,
    emailDelivery,
    closure,
    lastSentAt,
    lastResentAt,
    ...rest
  } = item;
  return {
    ...rest,
    closure: closure && {
      ...closure,
      at: closure.at ? fromDate({ date: closure.at }) : undefined,
    },
    lastSentAt: lastSentAt ? fromDate({ date: lastSentAt }) : null,
    lastResentAt: lastResentAt ? fromDate({ date: lastResentAt }) : undefined,
    createdAt: fromDate({ date: createdAt }),
    expiresAt: fromDate({ date: expiresAt }),
    emailDelivery: {
      state: emailDelivery.state,
      sentAt: emailDelivery.sentAt
        ? fromDate({ date: emailDelivery.sentAt })
        : undefined,
    },
  };
}

/** One invitation: the list row's facts, with its own status words (accepted, declined, revoked). */
export const invitationDetailResponseSchema =
  invitationListItemResponseSchema.extend({
    displayStatus: z.enum(INVITATION_DISPLAY_STATUS_OPTIONS),
  });

export const invitationListMapper = {
  toItemResponse,
  toResponse(page: InvitationListPage) {
    return {
      items: page.items.map(toItemResponse),
      nextCursor: page.nextCursor,
      counts: page.counts,
      options: page.options,
    };
  },
};
