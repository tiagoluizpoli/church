import type {
  CreateNotificationInput as InboxCreateNotificationInput,
  NotificationRepository as InboxNotificationRepository,
} from '@lunalabs/notifications';
import type { NotificationPayload } from '../../notification-kinds';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** The package's inbox storage, with the Church kinds and transaction. */
export type NotificationRepository = InboxNotificationRepository<
  NotificationPayload,
  TransactionContext
>;

export type CreateNotificationInput = InboxCreateNotificationInput<
  NotificationPayload,
  TransactionContext
>;
