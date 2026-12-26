import type { notificationKindDataSchemas } from './notification-kinds';
import type { BillingNotificationCategory } from '@/modules/billing/domain/billing-notification-kinds';
import type {
  CoreNotificationCategory,
  InboxKindCategories,
  InboxMinistryIdReaders,
} from '@/modules/core/domain/notification-kinds';
import type { SchedulingNotificationCategory } from '@/modules/scheduling/domain/scheduling-notification-kinds';

/** Every inbox kind, of every Module. */
export type NotificationKind = keyof typeof notificationKindDataSchemas;

/** Every inbox group, of every Module. */
export type NotificationCategory =
  | CoreNotificationCategory
  | SchedulingNotificationCategory
  | BillingNotificationCategory;

/** Every inbox kind with its category: a kind left out fails type-checking. */
export type NotificationKindCategories = InboxKindCategories<
  typeof notificationKindDataSchemas,
  NotificationCategory
>;

/** Every inbox kind with its Ministry id reader: a kind left out fails type-checking. */
export type NotificationMinistryIdReaders = InboxMinistryIdReaders<
  typeof notificationKindDataSchemas
>;
