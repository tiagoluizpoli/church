import { calendarDaySchema, type Instant, instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import { MinistryId, VolunteerId } from './branded-ids';
import type { ChurchIdentitySnapshot } from './church-identity-snapshot';
import {
  MINISTRY_ACCESS_LEVEL_OPTIONS,
  type MinistryAccessLevel,
} from './entities/ministry-membership';

/** The offer facts N1 renders (Spec 15): who invited, as what, until when. */
const ministryInvitationOfferFactsSchema = z.object({
  churchName: z.string(),
  churchTimezone: z.string(),
  inviterName: z.string(),
  ministryAccessLevel: z.enum(MINISTRY_ACCESS_LEVEL_OPTIONS),
  roleNames: z.array(z.string()),
  expiresAt: instantSchema,
});

/** The Church identity frozen when the notification is queued; absent on older rows. */
const queuedChurchIdentitySchema = z.object({
  churchLogoUrl: z.string().nullable().optional(),
  churchAccent: z.string().nullable().optional(),
  churchLocality: z.string().optional(),
});

/** The Church identity every queued Church-scoped request carries, each nullable but never absent. */
const requiredChurchIdentitySchema = z.object({
  churchLogoUrl: z.string().nullable(),
  churchAccent: z.string().nullable(),
});

/**
 * The typed kind/data map of member Notifications (ADR-0008). Data holds
 * identifiers for deep links plus display facts frozen at first delivery —
 * never finished text, so the UI renders words at read time in its locale.
 * Later Flow specs add their kind here together with its catalog messages.
 *
 * Inbox rows stored before Spec 15 hold only the deep-link identity and
 * Ministry name; they stay supported, so the offer facts are optional here
 * and required only where an email is prepared.
 */
export const ministryInvitationNotificationDataSchema = z.object({
  ministryInvitationId: z.uuid(),
  ministryId: z.uuid(),
  ministryName: z.string(),
  ...ministryInvitationOfferFactsSchema.partial().shape,
  ...queuedChurchIdentitySchema.shape,
});

/** Availability opened (initial Ask) and the reminder share their facts. */
export const availabilityNotificationDataSchema = z.object({
  /** The recipient's check; absent on rows frozen before deep links. */
  checkId: z.uuid().optional(),
  cycleId: z.uuid(),
  ministryId: z.uuid(),
  ministryName: z.string(),
  cycleName: z.string(),
  cycleStartDate: calendarDaySchema,
  cycleEndDate: calendarDaySchema,
  /** The recipient's own relevant Shifts; absent on rows frozen before it. */
  shiftCount: z.number().int().nonnegative().optional(),
  /** The ask record's Deadline at first delivery, when one was set. */
  answerBy: calendarDaySchema.optional(),
  /** Whether that Deadline had passed then, so bell and email word it alike. */
  deadlinePassed: z.boolean().optional(),
});

/** One of the recipient's Shifts, frozen when the Schedule is published. */
export const schedulePublishedShiftSchema = z.object({
  eventTitle: z.string(),
  roleName: z.string(),
  sectorName: z.string(),
  startsAt: instantSchema,
  endsAt: instantSchema,
});

export const schedulePublishedNotificationDataSchema = z.object({
  cycleId: z.uuid(),
  cycleName: z.string(),
  ministryId: z.uuid(),
  ministryName: z.string(),
  churchTimezone: z.string(),
  shifts: z.array(schedulePublishedShiftSchema).min(1),
});

export const scheduleUpdatedChangeSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('added'),
    assignment: schedulePublishedShiftSchema,
  }),
  z.object({
    kind: z.literal('removed'),
    assignment: schedulePublishedShiftSchema,
  }),
  z.object({
    kind: z.literal('moved'),
    before: schedulePublishedShiftSchema,
    after: schedulePublishedShiftSchema,
  }),
]);

export const scheduleUpdatedNotificationDataSchema =
  schedulePublishedNotificationDataSchema.omit({ shifts: true }).extend({
    changes: z.array(scheduleUpdatedChangeSchema).min(1),
  });

/**
 * N2: a Cycle was sent and the recipient leads these Ministries in it. The
 * Ministries are those captured at Send, named at first delivery.
 */
export const cycleReadyToPrepareNotificationDataSchema = z.object({
  cycleId: z.uuid(),
  cycleName: z.string(),
  cycleStartDate: calendarDaySchema,
  cycleEndDate: calendarDaySchema,
  eventCount: z.number().int().nonnegative(),
  ministries: z.array(z.object({ id: z.uuid(), name: z.string() })).min(1),
});

/**
 * N8: the leader kept the Volunteer on an Assignment and answered the Swap
 * request. Everything shown is frozen here; Spec 28's keep action supplies it.
 */
export const swapRequestAnsweredNotificationDataSchema = z.object({
  assignmentId: z.uuid(),
  ministryId: z.uuid(),
  ministryName: z.string(),
  /** The answering leader, frozen from their User name. */
  leaderName: z.string(),
  churchTimezone: z.string(),
  shift: schedulePublishedShiftSchema,
  reply: z.string().optional(),
});

/**
 * A leader covered the recipient's Swap request: they took the requester off
 * the Shift. Frozen at enqueue, so it still names the Shift once the
 * Assignment is gone; the message is the leader's optional note to them.
 */
export const swapRequestCoveredNotificationDataSchema = z.object({
  swapRequestId: z.uuid(),
  ministryId: z.uuid(),
  ministryName: z.string(),
  /** The covering leader, frozen from their User name. */
  leaderName: z.string(),
  churchTimezone: z.string(),
  shift: schedulePublishedShiftSchema,
  message: z.string().optional(),
});

/**
 * A cover placed the recipient on a Shift. It never names who they replace:
 * unknown keys are stripped, so a requester's name can never be frozen here.
 */
export const swapRequestPlacedNotificationDataSchema = z.object({
  assignmentId: z.uuid(),
  ministryId: z.uuid(),
  ministryName: z.string(),
  churchTimezone: z.string(),
  shift: schedulePublishedShiftSchema,
  message: z.string().optional(),
});

/** An availability check an add opened or reopened for the recipient. */
const ministryAddedOpenCheckSchema = z.object({
  cycleId: z.uuid(),
  cycleName: z.string(),
  checkId: z.uuid(),
});

/** A published Schedule of the Ministry in a Cycle that had not ended. */
const ministryAddedPublishedScheduleSchema = z.object({
  cycleId: z.uuid(),
  cycleName: z.string(),
});

/**
 * What was open for the recipient in the Ministry when the add committed.
 * Optional: rows stored before them render no open lines.
 */
const ministryAddedOpenSchema = z.object({
  openChecks: z.array(ministryAddedOpenCheckSchema).optional(),
  publishedSchedules: z.array(ministryAddedPublishedScheduleSchema).optional(),
});

/**
 * A ChurchAdmin or leader added the recipient to a Ministry. Every display
 * fact is resolved at delivery and frozen there: the Ministry and adder
 * names, and the membership's level and Role names (by name), as they stand.
 * The open lists are resolved when the add commits and carried as enqueued.
 */
export const ministryAddedNotificationDataSchema = z
  .object({
    membershipId: z.uuid(),
    ministryId: z.uuid(),
    ministryName: z.string(),
    actorName: z.string(),
    ministryAccessLevel: z.enum(MINISTRY_ACCESS_LEVEL_OPTIONS),
    roleNames: z.array(z.string()),
  })
  .extend(ministryAddedOpenSchema.shape);

/**
 * A ChurchAdmin or leader ended the recipient's Ministry Membership. The
 * Ministry and remover names are resolved at delivery and frozen there; the
 * message is the remover's optional note, as written.
 */
export const ministryRemovedNotificationDataSchema = z.object({
  membershipId: z.uuid(),
  ministryId: z.uuid(),
  ministryName: z.string(),
  actorName: z.string(),
  message: z.string().optional(),
});

/**
 * A ChurchAdmin made the recipient a Ministry leader or a volunteer. The
 * Ministry name is resolved at delivery and frozen there; the level is the
 * new one, as changed.
 */
export const ministryLeaderLevelChangedNotificationDataSchema = z.object({
  membershipId: z.uuid(),
  ministryId: z.uuid(),
  ministryName: z.string(),
  ministryAccessLevel: z.enum(MINISTRY_ACCESS_LEVEL_OPTIONS),
});

/**
 * N7: a Volunteer raised a Swap request. Frozen when raised, so the alert reads
 * the same whatever happens to the Assignment afterwards. The note is for
 * leaders and ChurchAdmins, which is who this goes to.
 */
export const swapRequestNotificationDataSchema = z.object({
  swapRequestId: z.uuid(),
  cycleId: z.uuid(),
  ministryId: z.uuid(),
  ministryName: z.string(),
  churchTimezone: z.string(),
  volunteerName: z.string(),
  shift: schedulePublishedShiftSchema,
  note: z.string().optional(),
});

/**
 * What changed about the Event, discriminated so later changes (a move) add a
 * variant without reshaping the add facts.
 */
export const eventChangedChangeSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('add'),
    start: instantSchema,
    end: instantSchema,
  }),
  z.object({
    kind: z.literal('move'),
    /** The moved scope's bounds before and after: read-only facts once moved. */
    previousStart: instantSchema,
    previousEnd: instantSchema,
    start: instantSchema,
    end: instantSchema,
    /** Distinct Volunteers of the recipient's Ministries on the moved scope, withdrawn ones included. */
    volunteerCount: z.number().int().nonnegative(),
    /** One line per recipient Ministry, in `ministries` order. */
    impacts: z
      .array(
        z.object({
          ministryId: z.uuid(),
          ministryName: z.string(),
          volunteerCount: z.number().int().nonnegative(),
          /** Availability answers in the Cycle were given for the old time. */
          answersGiven: z.boolean(),
        }),
      )
      .min(1),
  }),
  z.object({
    kind: z.literal('cancel'),
    /** The cancelled scope's bounds: the Event's, or the one EventTimeBlock's. */
    start: instantSchema,
    end: instantSchema,
    /** One line per recipient Ministry, in `ministries` order. */
    impacts: z
      .array(
        z.object({
          ministryId: z.uuid(),
          ministryName: z.string(),
          /** Distinct published Volunteers of the Ministry told by N9; may be 0. */
          volunteerCount: z.number().int().nonnegative(),
        }),
      )
      .min(1),
  }),
]);

/**
 * What lets N9 and N10 drop a hidden Event's title. Stored rows keep it; the
 * bell sets `hidden` at read time and an email queued while hidden carries it.
 */
const hideableNoticeShape = {
  /** Present when the notice is about this one block, not the whole Event. */
  eventTimeBlockId: z.uuid().optional(),
  /** True means: name the day and start time only, never the title. */
  hidden: z.boolean().optional(),
};

/**
 * N10: an admin changed a Sent Cycle's Event. One message per recipient; the
 * Ministries are those the recipient leads (or covers as fallback) that the
 * change affects, merged into one line each. Frozen when enqueued.
 */
export const eventChangedNotificationDataSchema = z.object({
  cycleId: z.uuid(),
  cycleName: z.string(),
  eventId: z.uuid(),
  eventTitle: z.string(),
  /** The acting ChurchAdmin, frozen from their User name. */
  adminName: z.string(),
  churchTimezone: z.string(),
  ministries: z.array(z.object({ id: z.uuid(), name: z.string() })).min(1),
  change: eventChangedChangeSchema,
  ...hideableNoticeShape,
});

/**
 * N9: an admin cancelled an Event or one of its EventTimeBlocks. One message
 * per Volunteer, listing every cancelled Shift that was already published to
 * them. Frozen before the cancellation writes, so it survives them.
 */
export const eventCancelledNotificationDataSchema = z.object({
  cycleId: z.uuid(),
  eventId: z.uuid(),
  eventTitle: z.string(),
  /** The cancelled scope's start: its day names the message. */
  start: instantSchema,
  churchTimezone: z.string(),
  shifts: z
    .array(
      schedulePublishedShiftSchema.extend({
        /** The Volunteer's own Ministry; absent on rows queued before it. */
        ministryId: z.uuid().optional(),
        ministryName: z.string().optional(),
      }),
    )
    .min(1),
  ...hideableNoticeShape,
});

export const notificationKindDataSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_invitation: ministryInvitationNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_opened: availabilityNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_reminder: availabilityNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_published: schedulePublishedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_updated: scheduleUpdatedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  cycle_ready_to_prepare: cycleReadyToPrepareNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request: swapRequestNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_answered: swapRequestAnsweredNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_covered: swapRequestCoveredNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_placed: swapRequestPlacedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_added: ministryAddedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_removed: ministryRemovedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_leader_level_changed:
    ministryLeaderLevelChangedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_changed: eventChangedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_cancelled: eventCancelledNotificationDataSchema,
} as const;

export const NOTIFICATION_KIND_OPTIONS = Object.keys(
  notificationKindDataSchemas,
) as [NotificationKind, ...NotificationKind[]];

export type NotificationKind = keyof typeof notificationKindDataSchemas;

export type NotificationDataOf<K extends NotificationKind> = z.infer<
  (typeof notificationKindDataSchemas)[K]
>;

/** A kind with its matching data, so `data` can never disagree with `kind`. */
export type NotificationPayload = {
  [K in NotificationKind]: { kind: K; data: NotificationDataOf<K> };
}[NotificationKind];

export function isNotificationKind(value: string): value is NotificationKind {
  return value in notificationKindDataSchemas;
}

/** The five groups the inbox files its kinds under, to filter and colour them. */
export const NOTIFICATION_CATEGORY_OPTIONS = [
  'schedules',
  'availability',
  'swaps',
  'ministries',
  'events',
] as const;

export type NotificationCategory =
  (typeof NOTIFICATION_CATEGORY_OPTIONS)[number];

/** Every inbox kind with its category: a kind left out fails type-checking. */
export type NotificationKindCategories = Record<
  NotificationKind,
  NotificationCategory
>;

/** Each inbox kind's category (spec #1425); derived when read, never stored. */
export const notificationKindCategories: NotificationKindCategories = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_published: 'schedules',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_updated: 'schedules',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_covered: 'schedules',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_placed: 'schedules',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  cycle_ready_to_prepare: 'schedules',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_opened: 'availability',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_reminder: 'availability',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request: 'swaps',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_answered: 'swaps',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_invitation: 'ministries',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_added: 'ministries',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_removed: 'ministries',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_leader_level_changed: 'ministries',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_changed: 'events',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_cancelled: 'events',
};

export interface NotificationCategoryOfInput {
  kind: NotificationKind;
}

export function notificationCategoryOf({
  kind,
}: NotificationCategoryOfInput): NotificationCategory {
  return notificationKindCategories[kind];
}

export interface NotificationKindsInInput {
  category: NotificationCategory;
}

/** The kinds a category files, for filtering the inbox by it. */
export function notificationKindsIn({
  category,
}: NotificationKindsInInput): NotificationKind[] {
  return (Object.keys(notificationKindCategories) as NotificationKind[]).filter(
    (kind) => notificationKindCategories[kind] === category,
  );
}

/** A kind's frozen data, handed to its Ministry id reader. */
export interface NotificationDataInput<K extends NotificationKind> {
  data: NotificationDataOf<K>;
}

/**
 * Every inbox kind with how its frozen data names Ministries: a kind left out
 * fails type-checking. The migration that backfilled stored rows reads the
 * same fields, so keep the two in step.
 */
export type NotificationMinistryIdReaders = {
  [K in NotificationKind]: (input: NotificationDataInput<K>) => string[];
};

/** The kinds about exactly one Ministry, named by `ministryId`. */
function oneMinistry({
  data,
}: NotificationDataInput<
  | 'ministry_invitation'
  | 'availability_opened'
  | 'availability_reminder'
  | 'schedule_published'
  | 'schedule_updated'
  | 'swap_request'
  | 'swap_request_answered'
  | 'swap_request_covered'
  | 'swap_request_placed'
  | 'ministry_added'
  | 'ministry_removed'
  | 'ministry_leader_level_changed'
>): string[] {
  return [data.ministryId];
}

/** The kinds that list the Ministries they name. */
function listedMinistries({
  data,
}: NotificationDataInput<
  'cycle_ready_to_prepare' | 'event_changed'
>): string[] {
  return data.ministries.map(({ id }) => id);
}

export const notificationMinistryIdReaders: NotificationMinistryIdReaders = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_invitation: oneMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_opened: oneMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_reminder: oneMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_published: oneMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_updated: oneMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  cycle_ready_to_prepare: listedMinistries,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request: oneMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_answered: oneMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_covered: oneMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_placed: oneMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_added: oneMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_removed: oneMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_leader_level_changed: oneMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_changed: listedMinistries,
  // Rows queued before Shifts carried their Ministry name none.
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_cancelled: ({ data }) =>
    data.shifts.flatMap(({ ministryId }) => (ministryId ? [ministryId] : [])),
};

export interface NotificationMinistryIdsInput {
  payload: NotificationPayload;
}

/**
 * The Ministries a Notification names, each once, in the order its data names
 * them; empty when it names none. Filled into the inbox row at first delivery.
 */
export function notificationMinistryIds({
  payload,
}: NotificationMinistryIdsInput): string[] {
  const read = notificationMinistryIdReaders[payload.kind] as (
    input: NotificationDataInput<NotificationKind>,
  ) => string[];
  return [...new Set(read({ data: payload.data }))];
}

/**
 * One Volunteer Transfer digest for one affected Ministry: the retired source
 * profile and the transfer's correlation id, which re-derives the withdrawn
 * Assignments from `assignment_audit` at delivery.
 */
const transferDigestRequestDataSchema = z.object({
  ministryId: z.uuid().transform((id) => MinistryId.from(id)),
  volunteerId: z.uuid().transform((id) => VolunteerId.from(id)),
  transferCorrelationId: z.string().min(1),
});

/**
 * What Church code enqueues per kind: identifiers only, validated before the
 * outbox row is written. Display facts are resolved at delivery and frozen by
 * each channel's first delivery (inbox row, prepared email). Every inbox kind
 * is enqueueable; the transfer kinds are email-only, so the inbox has no
 * template for them and stores no row.
 */
const availabilityRequestDataSchema = z.object({
  checkId: z.uuid().optional(),
  cycleId: z.uuid(),
  ministryId: z.uuid(),
});

const notificationEnqueueDataSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_invitation: z.object({
    ministryInvitationId: z.uuid(),
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_opened: availabilityRequestDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_reminder: availabilityRequestDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_published: schedulePublishedNotificationDataSchema.extend({
    churchName: z.string(),
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_updated: scheduleUpdatedNotificationDataSchema.extend({
    churchName: z.string(),
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  cycle_ready_to_prepare: z.object({
    cycleId: z.uuid(),
    /** The recipient's active Ministries at Send; never widened later. */
    ministryIds: z.array(z.uuid()).min(1),
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request: swapRequestNotificationDataSchema.extend({
    churchName: z.string(),
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_answered: swapRequestAnsweredNotificationDataSchema.extend({
    churchName: z.string(),
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_covered: swapRequestCoveredNotificationDataSchema.extend({
    churchName: z.string(),
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_placed: swapRequestPlacedNotificationDataSchema.extend({
    churchName: z.string(),
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_added: z
    .object({
      membershipId: z.uuid(),
      ministryId: z.uuid(),
      /** The adder's User id; never the recipient. */
      actorId: z.string().min(1),
    })
    .extend(ministryAddedOpenSchema.shape),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_removed: z.object({
    membershipId: z.uuid(),
    ministryId: z.uuid(),
    /** The remover's User id; never the recipient. */
    actorId: z.string().min(1),
    message: z.string().optional(),
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_leader_level_changed: z.object({
    membershipId: z.uuid(),
    ministryId: z.uuid(),
    ministryAccessLevel: z.enum(MINISTRY_ACCESS_LEVEL_OPTIONS),
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_changed: eventChangedNotificationDataSchema.extend({
    churchName: z.string(),
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_cancelled: eventCancelledNotificationDataSchema.extend({
    churchName: z.string(),
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  transfer_ministry_digest: transferDigestRequestDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  transfer_leaderless_ministry: transferDigestRequestDataSchema,
} as const satisfies Record<NotificationKind, z.ZodType> &
  Record<string, z.ZodType>;

/** What Church code hands `enqueue` per kind; the identity is stamped at queue time. */
export type NotificationEnqueueDataOf<K extends NotificationRequestKind> =
  z.infer<(typeof notificationEnqueueDataSchemas)[K]>;

/** Every enqueue kind, each persisted with the Church identity: a kind left out, or without it, fails type-checking. */
export type ChurchScopedRequestSchemas = {
  [K in NotificationEnqueueKind]: z.ZodType<ChurchIdentitySnapshot>;
};

type NotificationEnqueueKind = keyof typeof notificationEnqueueDataSchemas;

/**
 * What is persisted per kind: the enqueue data plus the required Church
 * identity snapshot, so a new Church kind cannot be queued without it.
 */
export const notificationRequestDataSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_invitation:
    notificationEnqueueDataSchemas.ministry_invitation.extend({
      ...requiredChurchIdentitySchema.shape,
      churchLocality: z.string().optional(),
    }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_opened:
    notificationEnqueueDataSchemas.availability_opened.extend(
      requiredChurchIdentitySchema.shape,
    ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_reminder:
    notificationEnqueueDataSchemas.availability_reminder.extend(
      requiredChurchIdentitySchema.shape,
    ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_published: notificationEnqueueDataSchemas.schedule_published.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_updated: notificationEnqueueDataSchemas.schedule_updated.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  cycle_ready_to_prepare:
    notificationEnqueueDataSchemas.cycle_ready_to_prepare.extend(
      requiredChurchIdentitySchema.shape,
    ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request: notificationEnqueueDataSchemas.swap_request.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_answered:
    notificationEnqueueDataSchemas.swap_request_answered.extend(
      requiredChurchIdentitySchema.shape,
    ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_covered:
    notificationEnqueueDataSchemas.swap_request_covered.extend(
      requiredChurchIdentitySchema.shape,
    ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_placed:
    notificationEnqueueDataSchemas.swap_request_placed.extend(
      requiredChurchIdentitySchema.shape,
    ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_added: notificationEnqueueDataSchemas.ministry_added.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_removed: notificationEnqueueDataSchemas.ministry_removed.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_leader_level_changed:
    notificationEnqueueDataSchemas.ministry_leader_level_changed.extend(
      requiredChurchIdentitySchema.shape,
    ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_changed: notificationEnqueueDataSchemas.event_changed.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_cancelled: notificationEnqueueDataSchemas.event_cancelled.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  transfer_ministry_digest:
    notificationEnqueueDataSchemas.transfer_ministry_digest.extend(
      requiredChurchIdentitySchema.shape,
    ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  transfer_leaderless_ministry:
    notificationEnqueueDataSchemas.transfer_leaderless_ministry.extend(
      requiredChurchIdentitySchema.shape,
    ),
} as const satisfies ChurchScopedRequestSchemas;

/** Every kind Church code can enqueue: the inbox kinds plus email-only kinds. */
export type NotificationRequestKind =
  keyof typeof notificationRequestDataSchemas;

export type NotificationRequestDataOf<K extends NotificationRequestKind> =
  z.infer<(typeof notificationRequestDataSchemas)[K]>;

/** A kind with its enqueued data, as persisted on the outbox row. */
export type NotificationRequest = {
  [K in NotificationRequestKind]: {
    kind: K;
    data: NotificationRequestDataOf<K>;
  };
}[NotificationRequestKind];

/** Everything the ministry_invitation templates render, resolved at delivery. */
export interface MinistryInvitationDeliveryFacts {
  ministryInvitationId: string;
  ministryId: string;
  ministryName: string;
  churchName: string;
  churchLogoUrl?: string | null;
  churchAccent?: string | null;
  churchLocality?: string;
  churchTimezone: string;
  inviterName: string;
  ministryAccessLevel: MinistryAccessLevel;
  roleNames: string[];
  expiresAt: Instant;
  redemptionUrl: string;
}

/** Delivery facts of the kinds whose inbox data is also the email's facts. */
export type AvailabilityDeliveryFacts =
  NotificationDataOf<'availability_opened'> & {
    churchName: string;
    churchLogoUrl?: string | null;
    churchAccent?: string | null;
    actionUrl: string;
  };
export type SchedulePublishedDeliveryFacts =
  NotificationDataOf<'schedule_published'> & {
    churchName: string;
    churchLogoUrl?: string | null;
    churchAccent?: string | null;
    actionUrl: string;
  };
export type ScheduleUpdatedDeliveryFacts =
  NotificationDataOf<'schedule_updated'> & {
    churchName: string;
    churchLogoUrl?: string | null;
    churchAccent?: string | null;
    actionUrl: string;
  };
export type SwapRequestAnsweredDeliveryFacts =
  NotificationDataOf<'swap_request_answered'> & {
    churchName: string;
    churchLogoUrl?: string | null;
    churchAccent?: string | null;
    /** The Assignment page. */
    actionUrl: string;
  };
export type SwapRequestCoveredDeliveryFacts =
  NotificationDataOf<'swap_request_covered'> & {
    churchName: string;
    churchLogoUrl?: string | null;
    churchAccent?: string | null;
    /** My schedule. */
    actionUrl: string;
  };
export type SwapRequestPlacedDeliveryFacts =
  NotificationDataOf<'swap_request_placed'> & {
    churchName: string;
    churchLogoUrl?: string | null;
    churchAccent?: string | null;
    /** The new Assignment's page. */
    actionUrl: string;
  };
export type MinistryAddedDeliveryFacts =
  NotificationDataOf<'ministry_added'> & {
    churchName: string;
    churchLogoUrl?: string | null;
    churchAccent?: string | null;
    /** Início. */
    actionUrl: string;
  };
export type MinistryRemovedDeliveryFacts =
  NotificationDataOf<'ministry_removed'> & {
    churchName: string;
    churchLogoUrl?: string | null;
    churchAccent?: string | null;
    /** Início. */
    actionUrl: string;
  };
export type MinistryLeaderLevelChangedDeliveryFacts =
  NotificationDataOf<'ministry_leader_level_changed'> & {
    churchName: string;
    churchLogoUrl?: string | null;
    churchAccent?: string | null;
    /** Início. */
    actionUrl: string;
  };
export type CycleReadyToPrepareDeliveryFacts =
  NotificationDataOf<'cycle_ready_to_prepare'> & {
    churchName: string;
    churchLogoUrl?: string | null;
    churchAccent?: string | null;
    churchTimezone: string;
    /** The single Ministry's Schedule, or the Cycle-preserving picker. */
    actionUrl: string;
  };

export type EventChangedDeliveryFacts = NotificationDataOf<'event_changed'> & {
  churchName: string;
  churchLogoUrl?: string | null;
  churchAccent?: string | null;
  /** The single Ministry's Schedule, or the Cycle-preserving picker. */
  actionUrl: string;
};

export type EventCancelledDeliveryFacts =
  NotificationDataOf<'event_cancelled'> & {
    churchName: string;
    churchLogoUrl?: string | null;
    churchAccent?: string | null;
    /** My schedule. */
    actionUrl: string;
  };

export type SwapRequestDeliveryFacts = NotificationDataOf<'swap_request'> & {
  churchName: string;
  churchLogoUrl?: string | null;
  churchAccent?: string | null;
  /** The board with this request open. */
  actionUrl: string;
};

/** JSON-safe copy of a withdrawn Assignment's actual Shift, so a prepared
 * email survives persistence unchanged (Instants, never `Date`s). */
export interface WithdrawnAssignmentEmailLine {
  startsAt: Instant;
  endsAt: Instant;
  eventTitle: string;
  roleName: string;
  sectorName: string;
}

/**
 * Everything both transfer email templates render, resolved and frozen at
 * first delivery. The Church is the *former* one; never the destination.
 */
export interface TransferDigestDeliveryFacts {
  churchName: string;
  /** Absolute URL; absent on payloads queued before the Church identity. */
  churchLogoUrl?: string | null;
  /** `#rrggbb`; absent means the app's default brand colour. */
  churchAccent?: string | null;
  churchTimezone: string;
  recipientFirstName: string;
  ministryName: string;
  volunteerName: string;
  withdrawnAssignments: WithdrawnAssignmentEmailLine[];
  /** Absolute `/schedules` link. */
  actionUrl: string;
}

/** Delivery facts by kind; later kinds add their entry here. */
export interface NotificationDeliveryDataByKind {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_invitation: MinistryInvitationDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_opened: AvailabilityDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_reminder: AvailabilityDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_published: SchedulePublishedDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_updated: ScheduleUpdatedDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  cycle_ready_to_prepare: CycleReadyToPrepareDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request: SwapRequestDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_answered: SwapRequestAnsweredDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_covered: SwapRequestCoveredDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_placed: SwapRequestPlacedDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_added: MinistryAddedDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_removed: MinistryRemovedDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_leader_level_changed: MinistryLeaderLevelChangedDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_changed: EventChangedDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_cancelled: EventCancelledDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  transfer_ministry_digest: TransferDigestDeliveryFacts;
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  transfer_leaderless_ministry: TransferDigestDeliveryFacts;
}

export type NotificationDeliveryData =
  NotificationDeliveryDataByKind[NotificationRequestKind];

const transferDigestDeliveryFactsSchema = z.object({
  churchName: z.string(),
  ...queuedChurchIdentitySchema.shape,
  churchTimezone: z.string(),
  recipientFirstName: z.string(),
  ministryName: z.string(),
  volunteerName: z.string(),
  withdrawnAssignments: z.array(
    z.object({
      startsAt: instantSchema,
      endsAt: instantSchema,
      eventTitle: z.string(),
      roleName: z.string(),
      sectorName: z.string(),
    }),
  ),
  actionUrl: z.string(),
});

const emailFactsSchema = z.object({
  churchName: z.string(),
  ...queuedChurchIdentitySchema.shape,
});

/**
 * What a frozen `facts` row must hold to render its email. Rows frozen before
 * a field joined the facts fail here and are skipped, never rendered with
 * invented or `undefined` values.
 */
export const notificationDeliveryFactsSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_invitation: ministryInvitationNotificationDataSchema
    .extend(ministryInvitationOfferFactsSchema.shape)
    .extend({ redemptionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_opened: availabilityNotificationDataSchema
    .extend(emailFactsSchema.shape)
    .extend({ actionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_reminder: availabilityNotificationDataSchema
    .extend(emailFactsSchema.shape)
    .extend({ actionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_published: schedulePublishedNotificationDataSchema
    .extend(emailFactsSchema.shape)
    .extend({ actionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_updated: scheduleUpdatedNotificationDataSchema
    .extend(emailFactsSchema.shape)
    .extend({ actionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  cycle_ready_to_prepare: cycleReadyToPrepareNotificationDataSchema
    .extend(emailFactsSchema.shape)
    .extend({ churchTimezone: z.string(), actionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request: swapRequestNotificationDataSchema
    .extend(emailFactsSchema.shape)
    .extend({ actionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_answered: swapRequestAnsweredNotificationDataSchema
    .extend(emailFactsSchema.shape)
    .extend({ actionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_covered: swapRequestCoveredNotificationDataSchema
    .extend(emailFactsSchema.shape)
    .extend({ actionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_placed: swapRequestPlacedNotificationDataSchema
    .extend(emailFactsSchema.shape)
    .extend({ actionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_added: ministryAddedNotificationDataSchema
    .extend(emailFactsSchema.shape)
    .extend({ actionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_removed: ministryRemovedNotificationDataSchema
    .extend(emailFactsSchema.shape)
    .extend({ actionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_leader_level_changed:
    ministryLeaderLevelChangedNotificationDataSchema
      .extend(emailFactsSchema.shape)
      .extend({ actionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_changed: eventChangedNotificationDataSchema
    .extend(emailFactsSchema.shape)
    .extend({ actionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_cancelled: eventCancelledNotificationDataSchema
    .extend(emailFactsSchema.shape)
    .extend({ actionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  transfer_ministry_digest: transferDigestDeliveryFactsSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  transfer_leaderless_ministry: transferDigestDeliveryFactsSchema,
} as const satisfies Record<NotificationRequestKind, z.ZodType>;
