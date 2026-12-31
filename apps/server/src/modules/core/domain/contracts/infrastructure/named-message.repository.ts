import type { NamedPerson } from '../../services/notifications/named-people.types';
import type { PreparedEmail } from './email-sender';
import type { OutboxMessageStatus } from './outbox.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface LockNamedInput {
  userId: string;
  tx: TransactionContext;
}

/** A queued or sent message that names the person, locked for the deletion. */
export interface NamedMessage {
  id: string;
  /** `notification`, or the invitation email kind. */
  kind: string;
  status: OutboxMessageStatus;
  /** A Notification's `{ to, kind, data, facts? }`, or a direct email's identifiers. */
  payload: Record<string, unknown>;
  /** The prepared email, once there is one. */
  emailRequest: PreparedEmail | null;
  namedPeople: NamedPerson[];
}

export interface SaveNamedMessageInput {
  id: string;
  payload: Record<string, unknown>;
  emailRequest: PreparedEmail | null;
  namedPeople: NamedPerson[];
  /** Set when the row was being sent: it goes back to pending, due then. */
  handBackUntil?: Date;
  tx: TransactionContext;
}

/** A stored Notification that names the person, locked for the deletion. */
export interface NamedNotification {
  id: string;
  data: Record<string, unknown>;
  namedPeople: NamedPerson[];
}

export interface SaveNamedNotificationInput {
  id: string;
  data: Record<string, unknown>;
  namedPeople: NamedPerson[];
  tx: TransactionContext;
}

/**
 * Other people's Notifications and messages that name a person (spec #1545,
 * section 8), found by the record each was written with.
 */
export interface NamedMessageRepository {
  /** The outbox rows naming them, locked, in ID order. */
  lockMessages(input: LockNamedInput): Promise<NamedMessage[]>;
  /**
   * The invitation emails about an invitation they sent, locked, in ID order:
   * each names its sender through the invitation, read while it still does.
   * A Church offer comes only while being sent, as it may not be prepared yet.
   */
  lockInvitationEmails(input: LockNamedInput): Promise<NamedMessage[]>;
  saveMessage(input: SaveNamedMessageInput): Promise<void>;
  /** The Notifications naming them, locked, in ID order. Read after the messages. */
  lockNotifications(input: LockNamedInput): Promise<NamedNotification[]>;
  saveNotification(input: SaveNamedNotificationInput): Promise<void>;
}
