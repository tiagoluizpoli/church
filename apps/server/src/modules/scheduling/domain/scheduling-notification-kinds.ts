import { calendarDaySchema, instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import {
  type ChurchScopedRequestSchemas,
  emailFactsSchema,
  type InboxDataInput,
  type InboxKindCategories,
  type InboxMinistryIdReaders,
  requiredChurchIdentitySchema,
} from '@/modules/core/domain/notification-kinds';
import type { NamedFieldsByKind } from '@/modules/core/domain/services/notifications/named-people.types';

/** Availability opened (initial Ask) and the reminder share their facts. */
export const availabilityNotificationDataSchema = z.object({
  /** The recipient's check. */
  checkId: z.uuid(),
  cycleId: z.uuid(),
  ministryId: z.uuid(),
  ministryName: z.string(),
  cycleName: z.string(),
  cycleStartDate: calendarDaySchema,
  cycleEndDate: calendarDaySchema,
  /** The recipient's own relevant Shifts; absent once they left the Ministry. */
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
 * N2: a Cycle was opened and the recipient leads these Ministries in it. The
 * Ministries are those captured at Open, named at first delivery.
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
 * N10: an admin changed an Open Cycle's Event. One message per recipient; the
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
        /** The Volunteer's own Ministry. */
        ministryId: z.uuid(),
        ministryName: z.string(),
      }),
    )
    .min(1),
  ...hideableNoticeShape,
});

/**
 * Scheduling's inbox kinds (spec #1542): the data each stores, frozen at first
 * delivery. Core reads them only through the composition root.
 */
export const schedulingNotificationKindDataSchemas = {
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
  event_changed: eventChangedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_cancelled: eventCancelledNotificationDataSchema,
} as const;

export type SchedulingNotificationKind =
  keyof typeof schedulingNotificationKindDataSchemas;

export type SchedulingNotificationDataOf<K extends SchedulingNotificationKind> =
  z.infer<(typeof schedulingNotificationKindDataSchemas)[K]>;

/**
 * The kinds that ask for something the Lock refuses: dropped, not delayed,
 * while Scheduling is locked (spec #1552). Every other kind tells people about
 * what stands, so it still goes out, a swap request queued before the Lock too.
 */
export const KINDS_DROPPED_WHILE_LOCKED: ReadonlySet<string> =
  new Set<SchedulingNotificationKind>([
    'cycle_ready_to_prepare',
    'availability_opened',
    'availability_reminder',
  ]);

/** A Scheduling kind with its matching data, so `data` can never disagree with `kind`. */
export type SchedulingNotificationPayload = {
  [K in SchedulingNotificationKind]: {
    kind: K;
    data: SchedulingNotificationDataOf<K>;
  };
}[SchedulingNotificationKind];

/** The four of the inbox's groups Scheduling files its kinds under. */
export const SCHEDULING_NOTIFICATION_CATEGORY_OPTIONS = [
  'schedules',
  'availability',
  'swaps',
  'events',
] as const;

export type SchedulingNotificationCategory =
  (typeof SCHEDULING_NOTIFICATION_CATEGORY_OPTIONS)[number];

/** Each Scheduling inbox kind's category (spec #1425); derived when read, never stored. */
export const schedulingNotificationKindCategories: InboxKindCategories<
  typeof schedulingNotificationKindDataSchemas,
  SchedulingNotificationCategory
> = {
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
  event_changed: 'events',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_cancelled: 'events',
};

/** The Scheduling kinds about exactly one Ministry, named by `ministryId`. */
function oneMinistry({
  data,
}: InboxDataInput<
  SchedulingNotificationDataOf<
    | 'availability_opened'
    | 'availability_reminder'
    | 'schedule_published'
    | 'schedule_updated'
    | 'swap_request'
    | 'swap_request_answered'
    | 'swap_request_covered'
    | 'swap_request_placed'
  >
>): string[] {
  return [data.ministryId];
}

/** The Scheduling kinds that list the Ministries they name. */
function listedMinistries({
  data,
}: InboxDataInput<
  SchedulingNotificationDataOf<'cycle_ready_to_prepare' | 'event_changed'>
>): string[] {
  return data.ministries.map(({ id }) => id);
}

/**
 * How each Scheduling inbox kind's frozen data names Ministries. The migration
 * that backfilled stored rows reads the same fields, so keep the two in step.
 */
export const schedulingNotificationMinistryIdReaders: InboxMinistryIdReaders<
  typeof schedulingNotificationKindDataSchemas
> = {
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
  event_changed: listedMinistries,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_cancelled: ({ data }) =>
    data.shifts.map(({ ministryId }) => ministryId),
};

const availabilityRequestDataSchema = z.object({
  checkId: z.uuid(),
  cycleId: z.uuid(),
  ministryId: z.uuid(),
});

/** What Scheduling code enqueues per kind; the identity is stamped at queue time. */
const notificationEnqueueDataSchemas = {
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
    /** The recipient's active Ministries at Open; never widened later. */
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
  event_changed: eventChangedNotificationDataSchema.extend({
    churchName: z.string(),
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_cancelled: eventCancelledNotificationDataSchema.extend({
    churchName: z.string(),
  }),
} as const satisfies Record<SchedulingNotificationKind, z.ZodType>;

/**
 * What is persisted per Scheduling kind: the enqueue data plus the required
 * Church identity snapshot, so a new kind cannot be queued without it.
 */
export const schedulingNotificationRequestDataSchemas = {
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
  event_changed: notificationEnqueueDataSchemas.event_changed.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_cancelled: notificationEnqueueDataSchemas.event_cancelled.extend(
    requiredChurchIdentitySchema.shape,
  ),
} as const satisfies ChurchScopedRequestSchemas<SchedulingNotificationKind>;

/** Scheduling's stored outbox schemas, from which its enqueue is built. */
export type SchedulingNotificationRequestSchemas =
  typeof schedulingNotificationRequestDataSchemas;

export type SchedulingNotificationRequestDataOf<
  K extends SchedulingNotificationKind,
> = z.infer<SchedulingNotificationRequestSchemas[K]>;

/** Delivery facts of the kinds whose inbox data is also the email's facts. */
export type AvailabilityDeliveryFacts =
  SchedulingNotificationDataOf<'availability_opened'> & {
    churchName: string;
    churchLogoUrl: string | null;
    churchAccent: string | null;
    actionUrl: string;
  };
export type SchedulePublishedDeliveryFacts =
  SchedulingNotificationDataOf<'schedule_published'> & {
    churchName: string;
    churchLogoUrl: string | null;
    churchAccent: string | null;
    actionUrl: string;
  };
export type ScheduleUpdatedDeliveryFacts =
  SchedulingNotificationDataOf<'schedule_updated'> & {
    churchName: string;
    churchLogoUrl: string | null;
    churchAccent: string | null;
    actionUrl: string;
  };
export type SwapRequestAnsweredDeliveryFacts =
  SchedulingNotificationDataOf<'swap_request_answered'> & {
    churchName: string;
    churchLogoUrl: string | null;
    churchAccent: string | null;
    /** The Assignment page. */
    actionUrl: string;
  };
export type SwapRequestCoveredDeliveryFacts =
  SchedulingNotificationDataOf<'swap_request_covered'> & {
    churchName: string;
    churchLogoUrl: string | null;
    churchAccent: string | null;
    /** My schedule. */
    actionUrl: string;
  };
export type SwapRequestPlacedDeliveryFacts =
  SchedulingNotificationDataOf<'swap_request_placed'> & {
    churchName: string;
    churchLogoUrl: string | null;
    churchAccent: string | null;
    /** The new Assignment's page. */
    actionUrl: string;
  };
export type CycleReadyToPrepareDeliveryFacts =
  SchedulingNotificationDataOf<'cycle_ready_to_prepare'> & {
    churchName: string;
    churchLogoUrl: string | null;
    churchAccent: string | null;
    churchTimezone: string;
    /** The single Ministry's Schedule, or the Cycle-preserving picker. */
    actionUrl: string;
  };

export type EventChangedDeliveryFacts =
  SchedulingNotificationDataOf<'event_changed'> & {
    churchName: string;
    churchLogoUrl: string | null;
    churchAccent: string | null;
    /** The single Ministry's Schedule, or the Cycle-preserving picker. */
    actionUrl: string;
  };

export type EventCancelledDeliveryFacts =
  SchedulingNotificationDataOf<'event_cancelled'> & {
    churchName: string;
    churchLogoUrl: string | null;
    churchAccent: string | null;
    /** My schedule. */
    actionUrl: string;
  };

export type SwapRequestDeliveryFacts =
  SchedulingNotificationDataOf<'swap_request'> & {
    churchName: string;
    churchLogoUrl: string | null;
    churchAccent: string | null;
    /** The board with this request open. */
    actionUrl: string;
  };

/**
 * What a frozen `facts` row must hold to render a Scheduling kind's email.
 * Rows frozen before a field joined the facts fail here and are skipped,
 * never rendered with invented or `undefined` values.
 */
export const schedulingNotificationDeliveryFactsSchemas = {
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
  event_changed: eventChangedNotificationDataSchema
    .extend(emailFactsSchema.shape)
    .extend({ actionUrl: z.string() }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_cancelled: eventCancelledNotificationDataSchema
    .extend(emailFactsSchema.shape)
    .extend({ actionUrl: z.string() }),
} as const satisfies Record<SchedulingNotificationKind, z.ZodType>;

/**
 * Who each Scheduling kind names, and where (spec #1545, section 8). All are
 * frozen when queued, so the fields are the same in its data, its facts and
 * its prepared email. `swap_request_placed` never names who it replaces.
 */
export const schedulingNotificationNamedFields = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request: { requester: { names: ['volunteerName'], words: ['note'] } },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_answered: {
    leader: { names: ['leaderName'], words: ['reply'] },
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_covered: {
    leader: { names: ['leaderName'], words: ['message'] },
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_placed: { leader: { words: ['message'] } },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_changed: { admin: { names: ['adminName'] } },
} as const satisfies NamedFieldsByKind;
