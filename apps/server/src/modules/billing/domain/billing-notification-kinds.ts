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

/** A Member Range by the members it holds; `upTo` null for the last one. */
const memberRangeSchema = z.object({
  from: z.number().int().nonnegative(),
  upTo: z.number().int().positive().nullable(),
});

/**
 * The count nears its Range's upper boundary (spec #1550, section 6): the
 * month's highest so far, the next Range and what each paid Module on would
 * cost in it.
 */
export const memberRangeApproachingNotificationDataSchema = z.object({
  memberCount: z.number().int().nonnegative(),
  nextRange: memberRangeSchema,
  modules: z.array(
    z.object({ module: z.string().min(1), priceReais: priceReaisSchema }),
  ),
});

/**
 * This month's highest is in a higher Range than last month's: what each paid
 * Module on costs on the next Bill, and what it cost at last month's Range.
 */
export const memberRangeCrossedNotificationDataSchema = z.object({
  memberCount: z.number().int().nonnegative(),
  memberRange: memberRangeSchema,
  previousRange: memberRangeSchema,
  modules: z.array(
    z.object({
      module: z.string().min(1),
      priceReais: priceReaisSchema,
      previousPriceReais: priceReaisSchema,
    }),
  ),
});

/**
 * A new price for the Church's Member Range, announced 30 days ahead (spec
 * #1550, section 7): what it pays from which Bill.
 */
export const priceChangeNotificationDataSchema = z.object({
  module: z.string().min(1),
  memberRange: memberRangeSchema,
  priceReais: z.number().int().positive(),
  /** The price in effect when it was announced; null with none. */
  previousPriceReais: priceReaisSchema,
  /** The issue date of the first Bill that charges it. */
  firstBillOn: calendarDaySchema,
});

/** When the Owner is told of a Terms version: on its announcement, then on its effective day. */
export const TERMS_NOTICE_MOMENT_OPTIONS = ['announced', 'effective'] as const;

/** A new Terms of Use version, for the Owner only (spec #1550, section 8). */
export const termsVersionNotificationDataSchema = z.object({
  version: z.string().min(1),
  effectiveFrom: instantSchema,
  /** The Church Timezone `effectiveFrom` is read in. */
  churchTimezone: z.string().min(1),
  moment: z.enum(TERMS_NOTICE_MOMENT_OPTIONS),
});

const turnedOffBaseSchema = z.object({
  module: z.string().min(1),
  /** When the turn-off applied, later than it was asked for. */
  appliedAt: instantSchema,
  /** The Church Timezone `appliedAt` is read in. */
  churchTimezone: z.string().min(1),
  /**
   * Set when Billing turned it off at the month's start after a Lock (spec
   * #1552); absent for one the Church asked for.
   */
  reason: z.literal('automatic').optional(),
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

/** Which "Bill issued" it is: payable now, with no Billing Profile, or payable soon. */
export const BILL_ISSUED_LINK_OPTIONS = [
  'ready',
  'no-profile',
  'later',
] as const;

/**
 * A Bill was issued (spec #1551 section 9): its amount and due day, once its
 * charge exists; at once with no Billing Profile, with "adicione os dados de
 * cobrança"; or, the provider down for `billing.billIssuedFallbackHours`,
 * with "o pagamento ainda está sendo preparado". It opens Faturamento; only
 * the Transactional email carries the provider's page.
 */
export const billIssuedNotificationDataSchema = z.object({
  billId: z.uuid(),
  /** The Bill's month, its 1st. */
  month: calendarDaySchema,
  amountCentavos: z.number().int().positive(),
  dueOn: calendarDaySchema,
  link: z.enum(BILL_ISSUED_LINK_OPTIONS),
});

/** What a "Payment confirmed" says of the Bill's Service Invoice. */
export const PAYMENT_CONFIRMED_INVOICE_OPTIONS = ['ready', 'later'] as const;

/** A Bill became paid. */
export const paymentConfirmedNotificationDataSchema = z.object({
  billId: z.uuid(),
  month: calendarDaySchema,
  amountCentavos: z.number().int().positive(),
  /** The day the payer paid. */
  paidOn: calendarDaySchema,
  /**
   * Its Service Invoice (spec #1553, section 8): ready, or to appear on
   * Faturamento later. Missing when none is coming, and on older rows.
   */
  invoice: z.enum(PAYMENT_CONFIRMED_INVOICE_OPTIONS).optional(),
});

/**
 * A payment attempt failed: a Pix Automático attempt (#1792), a saved card
 * later, with no new kind (Q12).
 */
export const paymentAttemptFailedNotificationDataSchema = z.object({
  billId: z.uuid(),
  amountCentavos: z.number().int().positive(),
  attemptedOn: calendarDaySchema,
  /** The next attempt's day; null when none is left. */
  nextAttemptOn: calendarDaySchema.nullable(),
});

/** The payment methods a Church can keep on file: Pix Automático only in B3 (Q12). */
export const PAYMENT_METHOD_OPTIONS = ['pix-automatic'] as const;

/**
 * Why a method on file stopped: the payer or their bank revoked the
 * authorization, it expired, or the bank refused it.
 */
export const PAYMENT_METHOD_STOP_REASON_OPTIONS = [
  'revoked',
  'expired',
  'refused',
] as const;

/**
 * Pix Automático can't pay this month's Bill (spec #1551 section 8): nothing
 * was scheduled two business days before its due day, so it is paid by Pix
 * or boleto this time.
 */
export const pixAutomaticUnavailableNotificationDataSchema = z.object({
  /** The Bill's due day. */
  dueOn: calendarDaySchema,
});

/** The method on file stopped working: the Church is back to Pix or boleto each month. */
export const paymentMethodStoppedNotificationDataSchema = z.object({
  method: z.enum(PAYMENT_METHOD_OPTIONS),
  reason: z.enum(PAYMENT_METHOD_STOP_REASON_OPTIONS),
});

/** The new Owner after a transfer: a method is on file, and they can replace it (#1305). */
export const paymentMethodOnFileNotificationDataSchema = z.object({
  method: z.enum(PAYMENT_METHOD_OPTIONS),
});

/** The three overdue notices of a Bill's Grace Period (spec #1552, section 11). */
export const OVERDUE_NOTICE_STAGES = ['first', 'reminder', 'last'] as const;

/** What every Grace Period notice of a Bill says beside its stage. */
const graceBillShape = {
  billId: z.uuid(),
  /** The Bill's month, its 1st. */
  month: calendarDaySchema,
  amountCentavos: z.number().int().positive(),
  /** No paid Module is on: nothing is locked, and none can be turned on until paid. */
  nothingToLock: z.boolean(),
  /** False without a payer: the notice asks for the Dados de cobrança. */
  hasPayer: z.boolean(),
};

/** A Bill is overdue: its first notice, the reminder or the last notice. */
export const billOverdueNotificationDataSchema = z.object({
  ...graceBillShape,
  dueOn: calendarDaySchema,
  stage: z.enum(OVERDUE_NOTICE_STAGES),
  /** The Lock date the last notice names; null on the others and with nothing to lock. */
  lockOn: calendarDaySchema.nullable(),
});

/**
 * An overdue notice as the inbox shows it: what paying the Bill still does,
 * from the state now (#2036), never stored. Absent once nothing is owed.
 */
export const billOverdueInboxDataSchema =
  billOverdueNotificationDataSchema.extend({
    toPay: z
      .object({
        /** The last day on which paying still avoids the Lock; null once it passed, or with none ahead. */
        by: calendarDaySchema.nullable(),
        /** The Lock applied: paying brings the paid Modules back. */
        locked: z.boolean(),
        /** Other Bills of the Church are overdue too: all must be paid. */
        hasOthers: z.boolean(),
      })
      .optional(),
  });

/** A whole refund or a lost chargeback made a paid Bill unpaid: its first notice. */
export const billReopenedNotificationDataSchema = z.object(graceBillShape);

/** The 1st's reminder to a Church that still owes with no paid Module on. */
export const debtStillOwedNotificationDataSchema = z.object({
  /** The month whose 1st it went on. */
  month: calendarDaySchema,
  /** What the overdue Bills add up to. */
  amountCentavos: z.number().int().positive(),
  /** False when an overdue Bill has no payer: it asks for the Dados de cobrança. */
  hasPayer: z.boolean(),
});

/** Who a Billing Lock bell is for: the Owner and Finance, or whoever else manages the Church. */
export const LOCK_AUDIENCE_OPTIONS = ['billing', 'manager'] as const;

/**
 * The Billing Lock applied (spec #1552, section 8): the paid Modules are
 * read-only. The manager's copy says nothing of money.
 */
export const billingLockAppliedNotificationDataSchema = z.object({
  audience: z.enum(LOCK_AUDIENCE_OPTIONS),
  lockedAt: instantSchema,
  /** The Church Timezone `lockedAt` is read in. */
  churchTimezone: z.string().min(1),
});

/**
 * The settle step cleared a Lock that had applied. A Waiver can do it too,
 * so it never says a payment was confirmed.
 */
export const billingUnlockedNotificationDataSchema = z.object({
  unlockedAt: instantSchema,
});

/** The Platform Operator waived a whole Bill (#1554); never the reason. */
export const billWaivedNotificationDataSchema = z.object({
  billId: z.uuid(),
  month: calendarDaySchema,
  amountCentavos: z.number().int().positive(),
});

/**
 * A Courtesy ends in 30 days (spec #1554, section 5): its last day, the first
 * Bill's day and what each paid Module on costs then, at the Church's Range.
 */
export const courtesyEndingNotificationDataSchema = z.object({
  /** The Courtesy's last day, in the Church's days. */
  until: calendarDaySchema,
  /** The first Bill's day: the 1st of the month after `until`. */
  firstBillOn: calendarDaySchema,
  /** Each paid Module on, at the price in effect on `firstBillOn`; empty with none on. */
  modules: z.array(
    z.object({ module: z.string().min(1), priceReais: priceReaisSchema }),
  ),
  /** False adds "Adicione os dados de cobrança". */
  hasBillingProfile: z.boolean(),
});

/**
 * An off Module's data is deleted on a day (spec #1555): 30 days before, then
 * 7. The Owner's stored bell counts the warning, so it carries the time off
 * it is for.
 */
export const moduleDataDeletionNotificationDataSchema = z.object({
  module: z.string().min(1),
  /** When the Module went off: the warning counts only for that time off. */
  offSince: instantSchema,
  /** The queue attempt: only the one still marked queued counts. */
  queuedAt: instantSchema,
  /** The day the data is deleted, in the Church's days. */
  deletionOn: calendarDaySchema,
  /** A Bill is overdue: turning the Module on again needs it paid first. */
  hasOverdueBill: z.boolean(),
});

/** The kind of each retention warning, `first` 30 days before, `last` 7. */
export const RETENTION_WARNING_KINDS = {
  first: 'module_data_deletion_soon',
  last: 'module_data_deletion_week',
} as const;

/**
 * Billing's inbox kinds: each kind's stored data, frozen at first delivery.
 * B3 (#1551) adds the money events and Pix Automático's here.
 */
export const billingNotificationKindDataSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  trial_ending: trialEndingNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_turned_off: moduleTurnedOffNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  member_range_approaching: memberRangeApproachingNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  member_range_crossed: memberRangeCrossedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  price_change: priceChangeNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  terms_version: termsVersionNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_data_deletion_soon: moduleDataDeletionNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_data_deletion_week: moduleDataDeletionNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_issued: billIssuedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_confirmed: paymentConfirmedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_attempt_failed: paymentAttemptFailedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  pix_automatic_unavailable: pixAutomaticUnavailableNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_method_stopped: paymentMethodStoppedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_method_on_file: paymentMethodOnFileNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_overdue: billOverdueInboxDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_reopened: billReopenedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  debt_still_owed: debtStillOwedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_lock_applied: billingLockAppliedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_unlocked: billingUnlockedNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  courtesy_ending: courtesyEndingNotificationDataSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_waived: billWaivedNotificationDataSchema,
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
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  member_range_approaching: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  member_range_crossed: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  price_change: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  terms_version: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_data_deletion_soon: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_data_deletion_week: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_issued: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_confirmed: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_attempt_failed: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  pix_automatic_unavailable: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_method_stopped: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_method_on_file: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_overdue: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_reopened: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  debt_still_owed: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_lock_applied: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_unlocked: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  courtesy_ending: 'billing',
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_waived: 'billing',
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
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  member_range_approaching: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  member_range_crossed: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  price_change: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  terms_version: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_data_deletion_soon: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_data_deletion_week: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_issued: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_confirmed: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_attempt_failed: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  pix_automatic_unavailable: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_method_stopped: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_method_on_file: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_overdue: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_reopened: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  debt_still_owed: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_lock_applied: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_unlocked: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  courtesy_ending: noMinistry,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_waived: noMinistry,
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

/**
 * Billing's email-only kinds: the Owner and Finance's email beside a bell
 * the managers also get, so the bell's own kind sends none (as Core's
 * Ownership Transfer `_email` kinds do). The inbox stores no row for them.
 */
const billingEmailOnlyDataSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_lock_applied_email: billingLockAppliedNotificationDataSchema.omit({
    audience: true,
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_turned_off_automatically_email: turnedOffBaseSchema
    .omit({ reason: true })
    .extend({ priceReais: priceReaisSchema }),
} as const;

/** Every kind Billing enqueues: its inbox kinds and its email-only ones. */
export type BillingNotificationRequestKind =
  | BillingNotificationKind
  | keyof typeof billingEmailOnlyDataSchemas;

/** What is persisted per kind: the facts the job knew, plus the Church identity. */
export const billingNotificationRequestDataSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  trial_ending: trialEndingNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_turned_off: moduleTurnedOffRequestSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  member_range_approaching: memberRangeApproachingNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  member_range_crossed: memberRangeCrossedNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  price_change: priceChangeNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  terms_version: termsVersionNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_data_deletion_soon: moduleDataDeletionNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_data_deletion_week: moduleDataDeletionNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_issued: billIssuedNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_confirmed: paymentConfirmedNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_attempt_failed: paymentAttemptFailedNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  pix_automatic_unavailable:
    pixAutomaticUnavailableNotificationDataSchema.extend(
      requiredChurchIdentitySchema.shape,
    ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_method_stopped: paymentMethodStoppedNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_method_on_file: paymentMethodOnFileNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_overdue: billOverdueNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_reopened: billReopenedNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  debt_still_owed: debtStillOwedNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_lock_applied: billingLockAppliedNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_unlocked: billingUnlockedNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  courtesy_ending: courtesyEndingNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_waived: billWaivedNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_lock_applied_email:
    billingEmailOnlyDataSchemas.billing_lock_applied_email.extend(
      requiredChurchIdentitySchema.shape,
    ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_turned_off_automatically_email:
    billingEmailOnlyDataSchemas.module_turned_off_automatically_email.extend(
      requiredChurchIdentitySchema.shape,
    ),
} as const satisfies ChurchScopedRequestSchemas<BillingNotificationRequestKind>;

export type BillingNotificationRequestSchemas =
  typeof billingNotificationRequestDataSchemas;

export type BillingNotificationRequestDataOf<
  K extends BillingNotificationRequestKind,
> = z.infer<BillingNotificationRequestSchemas[K]>;

/** Whether the recipient may open the page an email's button goes to; absent gives none. */
const pageAccessShape = { opensModules: z.boolean().optional() };

/** What a frozen row must hold to render a Billing kind's email or notice. */
export const billingNotificationDeliveryFactsSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  trial_ending: trialEndingNotificationDataSchema.extend({
    ...emailFactsSchema.shape,
    ...pageAccessShape,
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_turned_off: moduleTurnedOffRequestSchema,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  member_range_approaching: memberRangeApproachingNotificationDataSchema.extend(
    emailFactsSchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  member_range_crossed: memberRangeCrossedNotificationDataSchema.extend(
    emailFactsSchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  price_change: priceChangeNotificationDataSchema.extend(
    emailFactsSchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  terms_version: termsVersionNotificationDataSchema.extend(
    emailFactsSchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_data_deletion_soon: moduleDataDeletionNotificationDataSchema.extend({
    ...emailFactsSchema.shape,
    ...pageAccessShape,
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_data_deletion_week: moduleDataDeletionNotificationDataSchema.extend({
    ...emailFactsSchema.shape,
    ...pageAccessShape,
  }),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_issued: billIssuedNotificationDataSchema.extend(emailFactsSchema.shape),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_confirmed: paymentConfirmedNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_attempt_failed: paymentAttemptFailedNotificationDataSchema.extend(
    emailFactsSchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  pix_automatic_unavailable:
    pixAutomaticUnavailableNotificationDataSchema.extend(
      emailFactsSchema.shape,
    ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_method_stopped: paymentMethodStoppedNotificationDataSchema.extend(
    emailFactsSchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_method_on_file: paymentMethodOnFileNotificationDataSchema.extend(
    emailFactsSchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_overdue: billOverdueNotificationDataSchema.extend(
    emailFactsSchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_reopened: billReopenedNotificationDataSchema.extend(
    emailFactsSchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  debt_still_owed: debtStillOwedNotificationDataSchema.extend(
    emailFactsSchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_lock_applied: billingLockAppliedNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_unlocked: billingUnlockedNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  courtesy_ending: courtesyEndingNotificationDataSchema.extend(
    emailFactsSchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_waived: billWaivedNotificationDataSchema.extend(
    requiredChurchIdentitySchema.shape,
  ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_lock_applied_email:
    billingEmailOnlyDataSchemas.billing_lock_applied_email.extend(
      emailFactsSchema.shape,
    ),
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_turned_off_automatically_email:
    billingEmailOnlyDataSchemas.module_turned_off_automatically_email.extend(
      emailFactsSchema.shape,
    ),
} as const satisfies Record<BillingNotificationRequestKind, z.ZodType>;

export type TrialEndingDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['trial_ending']
>;

export type ModuleTurnedOffDeliveryFacts =
  BillingNotificationRequestDataOf<'module_turned_off'>;

export type MemberRangeApproachingDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['member_range_approaching']
>;

export type MemberRangeCrossedDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['member_range_crossed']
>;

export type PriceChangeDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['price_change']
>;

export type TermsVersionDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['terms_version']
>;

export type ModuleDataDeletionDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['module_data_deletion_soon']
>;

export type BillIssuedDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['bill_issued']
>;

export type PaymentConfirmedDeliveryFacts =
  BillingNotificationRequestDataOf<'payment_confirmed'>;

export type PaymentAttemptFailedDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['payment_attempt_failed']
>;

export type PixAutomaticUnavailableDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['pix_automatic_unavailable']
>;

export type PaymentMethodStoppedDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['payment_method_stopped']
>;

export type PaymentMethodOnFileDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['payment_method_on_file']
>;

export type BillOverdueDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['bill_overdue']
>;

export type BillReopenedDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['bill_reopened']
>;

export type DebtStillOwedDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['debt_still_owed']
>;

export type BillingLockAppliedDeliveryFacts =
  BillingNotificationRequestDataOf<'billing_lock_applied'>;

export type BillingUnlockedDeliveryFacts =
  BillingNotificationRequestDataOf<'billing_unlocked'>;

export type CourtesyEndingDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['courtesy_ending']
>;
export type BillWaivedDeliveryFacts =
  BillingNotificationRequestDataOf<'bill_waived'>;

export type BillingLockAppliedEmailDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['billing_lock_applied_email']
>;

export type ModuleTurnedOffAutomaticallyEmailDeliveryFacts = z.infer<
  (typeof billingNotificationDeliveryFactsSchemas)['module_turned_off_automatically_email']
>;
