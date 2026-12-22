import { calendarDaySchema, instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import {
  type ChurchScopedRequestSchemas,
  emailFactsSchema,
  type InboxKindCategories,
  type InboxMinistryIdReaders,
  requiredChurchIdentitySchema,
} from '@/modules/core/domain/notification-kinds';

/** A Module's monthly list price in whole reais; null with no price in effect. */
const priceReaisSchema = z.number().int().nonnegative().nullable();

/** A paid Module's Trial ends soon, and what it costs from then (spec #1550, section 8). */
export const trialEndingNotificationDataSchema = z.object({
  /** The paid Module's prefix (`scheduling`). */
  module: z.string().min(1),
  /** The Trial's last free day, in the Church's days. */
  lastDay: calendarDaySchema,
  /** The days before the last day this notice warns of: one of `billing.trialNoticeDays`. */
  daysBefore: z.number().int().positive(),
  /** The price it becomes, for the Church's Member Range when sent. */
  priceReais: priceReaisSchema,
});

const turnedOffBaseSchema = z.object({
  module: z.string().min(1),
  /** When the turn-off applied, later than it was asked for. */
  appliedAt: instantSchema,
  /** The Church Timezone `appliedAt` is read in. */
  churchTimezone: z.string().min(1),
});

/** Who a turn-off bell is for: the Owner and Finance, or whoever else manages the Church. */
export const TURN_OFF_AUDIENCE_OPTIONS = ['billing', 'manager'] as const;

/**
 * A turn-off asked for earlier took effect. The Owner and Finance read its
 * amount; an Admin's copy holds none.
 */
export const moduleTurnedOffNotificationDataSchema = z.discriminatedUnion(
  'audience',
  [
    turnedOffBaseSchema.extend({
      audience: z.literal('billing'),
      /** The monthly price the Church no longer pays. */
      priceReais: priceReaisSchema,
    }),
    turnedOffBaseSchema.extend({ audience: z.literal('manager') }),
  ],
);

/**
 * Billing's inbox kinds: each kind's stored data, frozen at first delivery.
 * B3 (#1551) adds the money events here.
 */
export const billingNotificationKindDataSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  trial_ending: trialEndingNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_turned_off: moduleTurnedOffNotificationDataSchema,
} as const;

export type BillingNotificationKind =
  keyof typeof billingNotificationKindDataSchemas;

export type BillingNotificationDataOf<K extends BillingNotificationKind> =
  z.infer<(typeof billingNotificationKindDataSchemas)[K]>;

/** Billing's one inbox group, Faturamento: it can't be muted. */
export const BILLING_NOTIFICATION_CATEGORY_OPTIONS = ['billing'] as const;

export type BillingNotificationCategory =
  (typeof BILLING_NOTIFICATION_CATEGORY_OPTIONS)[number];

/** Each Billing inbox kind's category (spec #1425); derived when read, never stored. */
export const billingNotificationKindCategories: InboxKindCategories<
  typeof billingNotificationKindDataSchemas,
  BillingNotificationCategory
> = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  trial_ending: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_turned_off: 'billing',
};

/** A billing notice names no Ministry, so no Ministry filter ever shows it. */
function noMinistry(): string[] {
  return [];
}

export const billingNotificationMinistryIdReaders: InboxMinistryIdReaders<
  typeof billingNotificationKindDataSchemas
> = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  trial_ending: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_turned_off: noMinistry,
};

/**
 * What the turn-off bell's outbox row carries: one shape for both audiences,
 * the amount only for the Owner and Finance.
 */
const moduleTurnedOffRequestSchema = turnedOffBaseSchema
  .extend({
    audience: z.enum(TURN_OFF_AUDIENCE_OPTIONS),
    priceReais: priceReaisSchema.optional(),
  })
  .extend(requiredChurchIdentitySchema.shape)
  .refine(
    ({ audience, priceReais }) =>
      (audience === 'billing') === (priceReais !== undefined),
    { message: 'only the Owner and Finance are told the amount' },
  );

/** What is persisted per kind: the facts the job knew, plus the Church identity. */
export const billingNotificationRequestDataSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  trial_ending: trialEndingNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_turned_off: moduleTurnedOffRequestSchema,
} as const satisfies ChurchScopedRequestSchemas<BillingNotificationKind>;

export type BillingNotificationRequestSchemas =
  typeof billingNotificationRequestDataSchemas;

export type BillingNotificationRequestDataOf<
  K extends BillingNotificationKind,
> = z.infer<BillingNotificationRequestSchemas[K]>;

/** What a frozen row must hold to render a Billing kind's email or notice. */
export const billingNotificationDeliveryFactsSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  trial_ending: trialEndingNotificationDataSchema.extend(
    emailFactsSchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_turned_off: moduleTurnedOffRequestSchema,
} as const satisfies Record<BillingNotificationKind, z.ZodType>;

export type TrialEndingDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['trial_ending']
>;

export type ModuleTurnedOffDeliveryFacts =
  BillingNotificationRequestDataOf<'module_turned_off'>;
