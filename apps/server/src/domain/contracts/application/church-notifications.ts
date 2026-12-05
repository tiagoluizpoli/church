import type { ChurchId, UserId } from '../../branded-ids';
import type {
  NotificationEnqueueDataOf,
  NotificationRequestKind,
} from '../../notification-kinds';
import type { UndoWindow } from './undo-window';
import type { ChurchIdentitySnapshotter } from '@/domain/contracts/application/church-identity-snapshotter';
import type { OutboxRepository } from '@/domain/contracts/infrastructure/outbox.repository';
import type { TransactionContext } from '@/domain/contracts/infrastructure/transaction-context';

/** A Notification's addressee: a User within one Church. Later fields stay optional. */
export interface ChurchRecipient {
  userId: UserId;
  churchId: ChurchId;
}

export interface EnqueueNotificationInput<K extends NotificationRequestKind> {
  /** The change's own transaction: the rows commit or roll back with it. */
  tx: TransactionContext;
  kind: K;
  to: ChurchRecipient[];
  /** The Church identity is stamped by `enqueue`, not supplied. */
  data: NotificationEnqueueDataOf<K>;
  /**
   * Holds the rows for an undo window: due only when it ends and tagged with
   * its key, so cancelling the window removes them. Absent, they are due now.
   */
  hold?: UndoWindow;
}

export interface IChurchNotifications {
  /**
   * Validates `data` for `kind` and writes one outbox row per recipient,
   * deduplicated by User within Church. Never sends; empty `to` writes nothing.
   * A `hold` makes the rows due at its window's end instead of now.
   */
  enqueue<K extends NotificationRequestKind>(
    input: EnqueueNotificationInput<K>,
  ): Promise<void>;
}

export interface ChurchNotificationsDependencies {
  outboxRepository: OutboxRepository;
  churchIdentity: ChurchIdentitySnapshotter;
}
