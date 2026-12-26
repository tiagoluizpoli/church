import type { z } from 'zod';
import type {
  NotificationCategory,
  NotificationKind,
  NotificationKindCategories,
  NotificationMinistryIdReaders,
} from './notification-kinds.types';
import {
  billingNotificationKindCategories,
  billingNotificationKindDataSchemas,
  billingNotificationMinistryIdReaders,
} from '@/modules/billing/domain/billing-notification-kinds';
import {
  coreNotificationKindCategories,
  coreNotificationKindDataSchemas,
  coreNotificationMinistryIdReaders,
  coreNotificationNamedFields,
  type InboxCategoryInput,
  type InboxDataInput,
  type InboxKindInput,
  type InboxKinds,
  type InboxPayloadInput,
} from '@/modules/core/domain/notification-kinds';
import type { NamedFieldsByKind } from '@/modules/core/domain/services/notifications/named-people.types';
import {
  schedulingNotificationKindCategories,
  schedulingNotificationKindDataSchemas,
  schedulingNotificationMinistryIdReaders,
  schedulingNotificationNamedFields,
} from '@/modules/scheduling/domain/scheduling-notification-kinds';

const core = coreNotificationKindDataSchemas;
const scheduling = schedulingNotificationKindDataSchemas;
const billing = billingNotificationKindDataSchemas;

/**
 * Every Module's inbox kinds, in the order the API publishes them: the
 * Ministry invitation, Scheduling's 11, Core's other three, Core's three
 * Ownership Transfer notices, then Billing's eighteen. A kind a
 * Module registers but this order leaves out fails type-checking.
 */
export const notificationKindDataSchemas = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_invitation: core.ministry_invitation,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_opened: scheduling.availability_opened,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_reminder: scheduling.availability_reminder,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_published: scheduling.schedule_published,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_updated: scheduling.schedule_updated,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  cycle_ready_to_prepare: scheduling.cycle_ready_to_prepare,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_changed: scheduling.event_changed,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_cancelled: scheduling.event_cancelled,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request: scheduling.swap_request,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_answered: scheduling.swap_request_answered,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_covered: scheduling.swap_request_covered,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_placed: scheduling.swap_request_placed,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_added: core.ministry_added,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_removed: core.ministry_removed,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_leader_level_changed: core.ministry_leader_level_changed,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ownership_transfer_started: core.ownership_transfer_started,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ownership_transfer_completed: core.ownership_transfer_completed,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ownership_transfer_cancelled: core.ownership_transfer_cancelled,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  trial_ending: billing.trial_ending,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_turned_off: billing.module_turned_off,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  member_range_approaching: billing.member_range_approaching,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  member_range_crossed: billing.member_range_crossed,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  price_change: billing.price_change,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  terms_version: billing.terms_version,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_data_deletion_soon: billing.module_data_deletion_soon,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_data_deletion_week: billing.module_data_deletion_week,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_issued: billing.bill_issued,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_confirmed: billing.payment_confirmed,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_attempt_failed: billing.payment_attempt_failed,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  pix_automatic_unavailable: billing.pix_automatic_unavailable,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_method_stopped: billing.payment_method_stopped,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_method_on_file: billing.payment_method_on_file,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_overdue: billing.bill_overdue,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_reopened: billing.bill_reopened,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  debt_still_owed: billing.debt_still_owed,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_lock_applied: billing.billing_lock_applied,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_unlocked: billing.billing_unlocked,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  courtesy_ending: billing.courtesy_ending,
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_waived: billing.bill_waived,
} as const satisfies Record<
  keyof typeof core | keyof typeof scheduling | keyof typeof billing,
  z.ZodType
>;

export const NOTIFICATION_KIND_OPTIONS = Object.keys(
  notificationKindDataSchemas,
) as [NotificationKind, ...NotificationKind[]];

/**
 * The groups the inbox files its kinds under, in the order the API publishes
 * them: Scheduling's first three, Core's Ministries, Scheduling's Events,
 * Core's Church (Igreja), then Billing's Faturamento.
 */
export const NOTIFICATION_CATEGORY_OPTIONS = [
  'schedules',
  'availability',
  'swaps',
  'ministries',
  'events',
  'church',
  'billing',
] as const satisfies readonly NotificationCategory[];

/** Each inbox kind's category (spec #1425); derived when read, never stored. */
export const notificationKindCategories: NotificationKindCategories = {
  ...coreNotificationKindCategories,
  ...schedulingNotificationKindCategories,
  ...billingNotificationKindCategories,
};

/**
 * Which fields of each kind name a person, every Module's (spec #1545,
 * section 8). Billing's kinds name nobody.
 */
export const notificationNamedFields: NamedFieldsByKind = {
  ...coreNotificationNamedFields,
  ...schedulingNotificationNamedFields,
};

export const notificationMinistryIdReaders: NotificationMinistryIdReaders = {
  ...coreNotificationMinistryIdReaders,
  ...schedulingNotificationMinistryIdReaders,
  ...billingNotificationMinistryIdReaders,
};

export function notificationCategoryOf({
  kind,
}: InboxKindInput): NotificationCategory {
  return notificationKindCategories[kind as NotificationKind];
}

/** The kinds a category files, for filtering the inbox by it. */
export function notificationKindsIn({
  category,
}: InboxCategoryInput): NotificationKind[] {
  return (Object.keys(notificationKindCategories) as NotificationKind[]).filter(
    (kind) => notificationKindCategories[kind] === category,
  );
}

/**
 * The Ministries a Notification names, each once, in the order its data names
 * them; empty when it names none. Filled into the inbox row at first delivery.
 */
export function notificationMinistryIds({
  payload,
}: InboxPayloadInput): string[] {
  const read = notificationMinistryIdReaders[
    payload.kind as NotificationKind
  ] as (input: InboxDataInput<unknown>) => string[];
  return [...new Set(read({ data: payload.data }))];
}

/** Every Module's inbox kinds, as Core reads them. */
export const inboxKinds: InboxKinds = {
  dataSchemas: notificationKindDataSchemas,
  categories: NOTIFICATION_CATEGORY_OPTIONS,
  categoryOf: notificationCategoryOf,
  kindsIn: notificationKindsIn,
  ministryIds: notificationMinistryIds,
};
