import type {
  CoreNotificationCategory,
  InboxKindCategories,
  InboxMinistryIdReaders,
} from '../../domain/notification-kinds';
import type { SchedulingNotificationCategory } from '../../domain/scheduling-notification-kinds';
import type { notificationKindDataSchemas } from './notification-kinds';

/** Every inbox kind, of every Module. */
export type NotificationKind = keyof typeof notificationKindDataSchemas;

/** Every inbox group, of every Module. */
export type NotificationCategory =
  | CoreNotificationCategory
  | SchedulingNotificationCategory;

/** Every inbox kind with its category: a kind left out fails type-checking. */
export type NotificationKindCategories = InboxKindCategories<
  typeof notificationKindDataSchemas,
  NotificationCategory
>;

/** Every inbox kind with its Ministry id reader: a kind left out fails type-checking. */
export type NotificationMinistryIdReaders = InboxMinistryIdReaders<
  typeof notificationKindDataSchemas
>;
