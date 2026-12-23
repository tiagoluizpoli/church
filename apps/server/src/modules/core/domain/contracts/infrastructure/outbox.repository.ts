import type {
  EnqueueNotificationOutboxMessageInput,
  OutboxMessageBase,
  NotificationOutboxMessage as PackageNotificationOutboxMessage,
  OutboxRepository as PackageOutboxRepository,
} from '@lunalabs/notifications';
import type { ChurchId } from '../../branded-ids/church-id';
import type {
  NotificationDeliveryData,
  NotificationRequest,
} from '../../notification-kinds';
import type { NamedPerson } from '../../services/notifications/named-people.types';
import type { PreparedEmail } from './email-sender';
import type { ChurchRecipient } from '@/modules/core/domain/contracts/application/church-notifications';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export type {
  ChannelOutcomes,
  HeldOutboxRow,
  OutboxMessageStatus,
  SettledChannelOutcome,
} from '@lunalabs/notifications';
export { OUTBOX_MESSAGE_STATUS_OPTIONS } from '@lunalabs/notifications';

export type OutboxMessageKind =
  | 'invitation.chained'
  | 'invitation.church-bootstrap'
  | 'notification'
  | 'billing.transactional';

/** A Church outbox row's common fields: its scope is the Church it was queued in. */
type ChurchOutboxMessageBase = OutboxMessageBase<PreparedEmail> & {
  scopeId: ChurchId;
};

/** The email channel's durable delivery state, for a Church's prepared email. */
export type OutboxEmailDelivery = NonNullable<
  ChurchOutboxMessageBase['emailDelivery']
>;

/** The Church identity frozen when the row is queued. */
export interface OutboxChurchIdentity {
  churchLogoUrl: string | null;
  churchAccent: string | null;
  churchLocality?: string;
}

export interface ChainedInvitationOutboxPayload extends OutboxChurchIdentity {
  ministryInvitationId: string;
  churchInvitationId: string;
}

/** Mirrors the payload `mintChained` enqueues (db-ministry-invitation-manager.ts). */
export interface ChainedInvitationOutboxMessage
  extends ChurchOutboxMessageBase {
  kind: 'invitation.chained';
  payload: ChainedInvitationOutboxPayload;
}

export interface MinistryInvitationOutboxPayload {
  ministryInvitationId: string;
}

export interface ChurchBootstrapOutboxPayload extends OutboxChurchIdentity {
  churchInvitationId: string;
}

/** T1 for an admin Church offer, enqueued by the admin invite (Spec 15); never by provisioning. */
export interface ChurchBootstrapOutboxMessage extends ChurchOutboxMessageBase {
  kind: 'invitation.church-bootstrap';
  payload: ChurchBootstrapOutboxPayload;
}

/** One Notification to one recipient (ADR-0008), written by `notifications.enqueue`. */
export type NotificationOutboxPayload = NotificationRequest & {
  to: ChurchRecipient;
  /** Display facts frozen at the row's first resolution; retries reuse them. */
  facts?: NotificationDeliveryData;
};

export type NotificationOutboxMessage = PackageNotificationOutboxMessage<
  ChurchRecipient,
  PreparedEmail,
  NotificationOutboxPayload
> & { scopeId: ChurchId };

/**
 * A Billing Transactional email to an address that is no User's (ADR-0008),
 * the Billing Profile's email. Billing queues it and reads its payload.
 */
export interface BillingTransactionalOutboxMessage
  extends ChurchOutboxMessageBase {
  kind: 'billing.transactional';
  payload: Readonly<Record<string, unknown>>;
}

export type OutboxMessage =
  | ChainedInvitationOutboxMessage
  | ChurchBootstrapOutboxMessage
  | NotificationOutboxMessage
  | BillingTransactionalOutboxMessage;

/** A Notification's row as Church code queues it: with who it names (spec #1545). */
export type EnqueueChurchNotificationInput =
  EnqueueNotificationOutboxMessageInput<
    TransactionContext,
    NotificationOutboxMessage['payload']
  > & {
    namedPeople?: NamedPerson[];
  };

/**
 * The package's outbox storage, with the Church's rows and transaction. Its
 * writes made while a row is sent refuse once the row is no longer being
 * sent, so an account deletion that cleaned it meanwhile is never undone.
 */
export type OutboxRepository = Omit<
  PackageOutboxRepository<TransactionContext, OutboxMessage, PreparedEmail>,
  'enqueueNotification'
> & {
  enqueueNotification(input: EnqueueChurchNotificationInput): Promise<void>;
};
