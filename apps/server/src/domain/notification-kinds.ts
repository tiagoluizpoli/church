import { type Instant, instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import { MinistryId } from './branded-ids/ministry-id';
import { VolunteerId } from './branded-ids/volunteer-id';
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

/** The Church identity frozen when the notification is queued. */
const queuedChurchIdentitySchema = z.object({
  churchLogoUrl: z.string().nullable(),
  churchAccent: z.string().nullable(),
  /** Absent when the Church has no Main Address. */
  churchLocality: z.string().optional(),
});

/** The Church identity every queued Church-scoped request carries, each nullable but never absent. */
export const requiredChurchIdentitySchema = z.object({
  churchLogoUrl: z.string().nullable(),
  churchAccent: z.string().nullable(),
});

/**
 * The typed kind/data map of member Notifications (ADR-0008). Data holds
 * identifiers for deep links plus display facts frozen at first delivery —
 * never finished text, so the UI renders words at read time in its locale.
 * Later Flow specs add their kind here together with its catalog messages.
 */
export const ministryInvitationNotificationDataSchema = z.object({
  ministryInvitationId: z.uuid(),
  ministryId: z.uuid(),
  ministryName: z.string(),
  ...ministryInvitationOfferFactsSchema.shape,
  ...queuedChurchIdentitySchema.shape,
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
 * Each list is left out when empty, so its absence means none.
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

/** Core's inbox kinds: the Ministry invitation and the membership notices. */
export const coreNotificationKindDataSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_invitation: ministryInvitationNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_added: ministryAddedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_removed: ministryRemovedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_leader_level_changed:
    ministryLeaderLevelChangedNotificationDataSchema,
} as const;

type CoreInboxKind = keyof typeof coreNotificationKindDataSchemas;

export type CoreNotificationDataOf<K extends CoreInboxKind> = z.infer<
  (typeof coreNotificationKindDataSchemas)[K]
>;

/** The one of the inbox's groups Core files its kinds under. */
export const CORE_NOTIFICATION_CATEGORY_OPTIONS = ['ministries'] as const;

export type CoreNotificationCategory =
  (typeof CORE_NOTIFICATION_CATEGORY_OPTIONS)[number];

/** Each Core inbox kind's category (spec #1425); derived when read, never stored. */
export const coreNotificationKindCategories: InboxKindCategories<
  typeof coreNotificationKindDataSchemas,
  CoreNotificationCategory
> = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_invitation: 'ministries',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_added: 'ministries',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_removed: 'ministries',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_leader_level_changed: 'ministries',
};

/** Every Core inbox kind is about exactly one Ministry, named by `ministryId`. */
function oneMinistry({
  data,
}: InboxDataInput<CoreNotificationDataOf<CoreInboxKind>>): string[] {
  return [data.ministryId];
}

/**
 * How each Core inbox kind's frozen data names Ministries. The migration that
 * backfilled stored rows reads the same fields, so keep the two in step.
 */
export const coreNotificationMinistryIdReaders: InboxMinistryIdReaders<
  typeof coreNotificationKindDataSchemas
> = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_invitation: oneMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_added: oneMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_removed: oneMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_leader_level_changed: oneMinistry,
};

/**
 * A stored notice as Core sees it: a kind plus its data. Each Module keeps
 * exact types for its own kinds; Core reads every kind's data through the
 * composed `InboxKinds`.
 */
export interface NotificationPayload {
  kind: string;
  data: Record<string, unknown>;
}

/** A Module's inbox kinds: each kind's stored data schema. */
export type InboxDataSchemas = Record<
  string,
  z.ZodType<NotificationPayload['data']>
>;

/** Every inbox kind of a Module with its category: a kind left out fails type-checking. */
export type InboxKindCategories<
  S extends InboxDataSchemas,
  TCategory extends string,
> = Record<keyof S, TCategory>;

/** A kind's frozen data, handed to its Ministry id reader. */
export interface InboxDataInput<TData> {
  data: TData;
}

/**
 * Every inbox kind of a Module with how its frozen data names Ministries: a
 * kind left out fails type-checking.
 */
export type InboxMinistryIdReaders<S extends InboxDataSchemas> = {
  [K in keyof S]: (input: InboxDataInput<z.infer<S[K]>>) => string[];
};

export interface InboxKindInput {
  kind: string;
}

export interface InboxCategoryInput {
  category: string;
}

export interface InboxPayloadInput {
  payload: NotificationPayload;
}

/**
 * Every Module's inbox kinds as Core reads them, composed at the root in the
 * API's order: what each stores, the group it is filed under and the
 * Ministries it names.
 */
export interface InboxKinds {
  /** Each inbox kind's stored data, in the API's order. */
  dataSchemas: Readonly<InboxDataSchemas>;
  /** The groups the inbox files its kinds under, in the API's order. */
  categories: readonly [string, ...string[]];
  /** The kind's category (spec #1425); derived when read, never stored. */
  categoryOf(input: InboxKindInput): string;
  /** The kinds a category files, for filtering the inbox by it. */
  kindsIn(input: InboxCategoryInput): string[];
  /**
   * The Ministries a notice names, each once, in the order its data names
   * them; empty when it names none. Filled into the inbox row at first delivery.
   */
  ministryIds(input: InboxPayloadInput): string[];
}

/** One withdrawn Assignment as its actual Shift, never its EventTimeBlock. */
const withdrawnAssignmentLineSchema = z.object({
  startsAt: instantSchema,
  endsAt: instantSchema,
  eventTitle: z.string(),
  roleName: z.string(),
  sectorName: z.string(),
});

/**
 * One Volunteer Transfer digest for one affected Ministry: the retired source
 * profile, the transfer's correlation id and the Assignments it withdrew
 * there, worked out by Scheduling at transfer time (ordered by Shift start).
 */
const transferDigestRequestDataSchema = z.object({
  ministryId: z.uuid().transform((id) => MinistryId.from(id)),
  volunteerId: z.uuid().transform((id) => VolunteerId.from(id)),
  transferCorrelationId: z.string().min(1),
  withdrawnAssignments: z.array(withdrawnAssignmentLineSchema),
});

/**
 * What Church code enqueues per kind: identifiers only, validated before the
 * outbox row is written. Display facts are resolved at delivery and frozen by
 * each channel's first delivery (inbox row, prepared email). Every inbox kind
 * is enqueueable; the transfer kinds are email-only, so the inbox has no
 * template for them and stores no row.
 */
const notificationEnqueueDataSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_invitation: z.object({
    ministryInvitationId: z.uuid(),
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
  transfer_ministry_digest: transferDigestRequestDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  transfer_leaderless_ministry: transferDigestRequestDataSchema,
} as const satisfies Record<CoreInboxKind, z.ZodType> &
  Record<string, z.ZodType>;

/** What Core code hands `enqueue` per kind; the identity is stamped at queue time. */
export type NotificationEnqueueDataOf<K extends CoreNotificationRequestKind> =
  z.infer<(typeof notificationEnqueueDataSchemas)[K]>;

/** A Module's stored outbox schemas by kind, each persisted with the Church identity. */
export type ChurchScopedRequestSchemas<TKind extends string> = Record<
  TKind,
  z.ZodType<ChurchIdentitySnapshot & NotificationRequest['data']>
>;

/** Any Module's stored outbox schemas: what an enqueue is built from. */
export type RequestSchemas = ChurchScopedRequestSchemas<string>;

/** What a Module's code hands `enqueue` for a kind: its stored data without the Church identity. */
export type EnqueueData<S extends RequestSchemas, K extends keyof S> = Omit<
  z.infer<S[K]>,
  keyof ChurchIdentitySnapshot
>;

type CoreNotificationRequestKind = keyof typeof notificationEnqueueDataSchemas;

/**
 * What is persisted per kind: the enqueue data plus the required Church
 * identity snapshot, so a new Church kind cannot be queued without it.
 */
export const coreNotificationRequestDataSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_invitation:
    notificationEnqueueDataSchemas.ministry_invitation.extend({
      ...requiredChurchIdentitySchema.shape,
      churchLocality: z.string().optional(),
    }),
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
  transfer_ministry_digest:
    notificationEnqueueDataSchemas.transfer_ministry_digest.extend(
      requiredChurchIdentitySchema.shape,
    ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  transfer_leaderless_ministry:
    notificationEnqueueDataSchemas.transfer_leaderless_ministry.extend(
      requiredChurchIdentitySchema.shape,
    ),
} as const satisfies ChurchScopedRequestSchemas<CoreNotificationRequestKind>;

/** Core's stored outbox schemas, from which its enqueue is built. */
export type CoreNotificationRequestSchemas =
  typeof coreNotificationRequestDataSchemas;

export type CoreNotificationRequestDataOf<
  K extends CoreNotificationRequestKind,
> = z.infer<CoreNotificationRequestSchemas[K]>;

/** A notification kind as Core sees it: the name its Module gave it. */
export type NotificationRequestKind = string;

/** A kind with its enqueued data, as persisted on the outbox row. */
export interface NotificationRequest {
  kind: NotificationRequestKind;
  data: Record<string, unknown>;
}

/** Everything the ministry_invitation templates render, resolved at delivery. */
export interface MinistryInvitationDeliveryFacts {
  ministryInvitationId: string;
  ministryId: string;
  ministryName: string;
  churchName: string;
  churchLogoUrl: string | null;
  churchAccent: string | null;
  churchLocality?: string;
  churchTimezone: string;
  inviterName: string;
  ministryAccessLevel: MinistryAccessLevel;
  roleNames: string[];
  expiresAt: Instant;
  redemptionUrl: string;
}

export type MinistryAddedDeliveryFacts =
  CoreNotificationDataOf<'ministry_added'> & {
    churchName: string;
    churchLogoUrl: string | null;
    churchAccent: string | null;
    /** Início. */
    actionUrl: string;
  };
export type MinistryRemovedDeliveryFacts =
  CoreNotificationDataOf<'ministry_removed'> & {
    churchName: string;
    churchLogoUrl: string | null;
    churchAccent: string | null;
    /** Início. */
    actionUrl: string;
  };
export type MinistryLeaderLevelChangedDeliveryFacts =
  CoreNotificationDataOf<'ministry_leader_level_changed'> & {
    churchName: string;
    churchLogoUrl: string | null;
    churchAccent: string | null;
    /** Início. */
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
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  churchTimezone: string;
  recipientFirstName: string;
  ministryName: string;
  volunteerName: string;
  withdrawnAssignments: WithdrawnAssignmentEmailLine[];
  /** Absolute `/schedules` link. */
  actionUrl: string;
}

/** Any kind's delivery facts, as Core sees them: only the kind's own handler reads them. */
export type NotificationDeliveryData = unknown;

/** Delivery facts as read at delivery, before the Church identity frozen at
 * queue time is added to them. */
export type ResolvedDeliveryFacts<F> = F extends unknown
  ? Omit<F, 'churchLogoUrl' | 'churchAccent'>
  : never;

const transferDigestDeliveryFactsSchema = z.object({
  churchName: z.string(),
  ...queuedChurchIdentitySchema.shape,
  churchTimezone: z.string(),
  recipientFirstName: z.string(),
  ministryName: z.string(),
  volunteerName: z.string(),
  withdrawnAssignments: z.array(withdrawnAssignmentLineSchema),
  actionUrl: z.string(),
});

export const emailFactsSchema = z.object({
  churchName: z.string(),
  ...queuedChurchIdentitySchema.shape,
});

/**
 * What a frozen `facts` row must hold to render its email. Rows frozen before
 * a field joined the facts fail here and are skipped, never rendered with
 * invented or `undefined` values.
 */
export const coreNotificationDeliveryFactsSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_invitation: ministryInvitationNotificationDataSchema
    .extend(ministryInvitationOfferFactsSchema.shape)
    .extend({ redemptionUrl: z.string() }),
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
  transfer_ministry_digest: transferDigestDeliveryFactsSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  transfer_leaderless_ministry: transferDigestDeliveryFactsSchema,
} as const satisfies Record<CoreNotificationRequestKind, z.ZodType>;
