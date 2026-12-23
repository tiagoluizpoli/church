import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { EnqueueData, RequestSchemas } from '../../notification-kinds';
import type {
  NamedFieldsByKind,
  NamedRoles,
} from '../../services/notifications/named-people.types';
import type { UndoWindow } from './undo-window';
import type { ChurchIdentitySnapshotter } from '@/modules/core/domain/contracts/application/church-identity-snapshotter';
import type { OutboxRepository } from '@/modules/core/domain/contracts/infrastructure/outbox.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** A Notification's addressee: a User within one Church. Later fields stay optional. */
export interface ChurchRecipient {
  userId: UserId;
  churchId: ChurchId;
}

export interface EnqueueNotificationInput<
  S extends RequestSchemas,
  K extends keyof S & string,
> {
  /** The change's own transaction: the rows commit or roll back with it. */
  tx: TransactionContext;
  kind: K;
  to: ChurchRecipient[];
  /** The Church identity is stamped by `enqueue`, not supplied. */
  data: EnqueueData<S, K>;
  /**
   * Holds the rows for an undo window: due only when it ends and tagged with
   * its key, so cancelling the window removes them. Absent, they are due now.
   */
  hold?: UndoWindow;
  /**
   * Who plays each part the kind declares it names (spec #1545, section 8),
   * recorded on each row so an account deletion can clean it.
   */
  named?: NamedRoles;
}

/**
 * One Module's enqueue, built at the composition root from that Module's map
 * of kind to stored schema: it takes only the Module's own kinds and data.
 */
export interface IChurchNotifications<S extends RequestSchemas> {
  /**
   * Validates `data` for `kind` and writes one outbox row per recipient,
   * deduplicated by User within Church. Never sends; empty `to` writes nothing.
   * A `hold` makes the rows due at its window's end instead of now.
   */
  enqueue<K extends keyof S & string>(
    input: EnqueueNotificationInput<S, K>,
  ): Promise<void>;
}

export interface ChurchNotificationsDependencies<S extends RequestSchemas> {
  outboxRepository: OutboxRepository;
  churchIdentity: ChurchIdentitySnapshotter;
  /** The Module's stored schema per kind, each carrying the Church identity. */
  schemas: S;
  /** Which fields of each kind name a person; absent, its kinds name nobody. */
  namedFields?: NamedFieldsByKind;
}
