import {
  ministryInvitation,
  notification,
  outboxInvitationSubject,
  outboxMessage,
} from '@church/db';
import { and, asc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import type { PreparedEmail } from '../../domain/contracts/infrastructure/email-sender';
import type {
  LockNamedInput,
  NamedMessage,
  NamedMessageRepository,
  NamedNotification,
  SaveNamedMessageInput,
  SaveNamedNotificationInput,
} from '../../domain/contracts/infrastructure/named-message.repository';
import type {
  DrizzleNamedMessageRepositoryInput,
  LockOutboxRowsInput,
  NamesPersonInput,
} from './drizzle-named-message.repository.types';
import { getClient } from './helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** The record's entries of this person: served by the jsonb_path_ops index. */
function namesPerson({ column, userId }: NamesPersonInput) {
  return sql`${column} @> ${JSON.stringify([{ userId }])}::jsonb`;
}

export class DrizzleNamedMessageRepository implements NamedMessageRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleNamedMessageRepositoryInput) {
    this.db = db;
  }

  async lockMessages({ userId, tx }: LockNamedInput): Promise<NamedMessage[]> {
    return this.lock({
      where: namesPerson({ column: outboxMessage.namedPeople, userId }),
      tx,
    });
  }

  async lockInvitationEmails({
    userId,
    tx,
  }: LockNamedInput): Promise<NamedMessage[]> {
    const db = getClient({ db: this.db, tx });
    const theirs = eq(ministryInvitation.inviterId, userId);
    const subject = outboxInvitationSubject(outboxMessage.payload);
    return this.lock({
      where: or(
        and(
          eq(outboxMessage.kind, 'invitation.chained'),
          inArray(
            subject,
            db
              .select({ id: sql<string>`${ministryInvitation.id}::text` })
              .from(ministryInvitation)
              .where(theirs),
          ),
        ),
        // A Church Invitation's one email lists every Ministry's offer and
        // records each sender's entries when prepared, so `lockMessages` finds
        // it then. One being sent may hold what a worker read before: handed back.
        and(
          eq(outboxMessage.kind, 'invitation.church-bootstrap'),
          eq(outboxMessage.status, 'processing'),
          inArray(
            subject,
            db
              .select({ id: ministryInvitation.churchInvitationId })
              .from(ministryInvitation)
              .where(
                and(theirs, isNotNull(ministryInvitation.churchInvitationId)),
              ),
          ),
        ),
      ),
      tx,
    });
  }

  async saveMessage({
    id,
    payload,
    emailRequest,
    namedPeople,
    handBackUntil,
    tx,
  }: SaveNamedMessageInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(outboxMessage)
      .set({
        payload,
        emailRequest,
        namedPeople,
        ...(handBackUntil && {
          status: 'pending' as const,
          scheduledFor: handBackUntil,
          // The old worker's claim ends: none of its writes land (R10).
          claimToken: null,
        }),
      })
      .where(eq(outboxMessage.id, id));
  }

  private async lock({
    where,
    tx,
  }: LockOutboxRowsInput): Promise<NamedMessage[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({
        id: outboxMessage.id,
        kind: outboxMessage.kind,
        status: outboxMessage.status,
        payload: outboxMessage.payload,
        emailRequest: outboxMessage.emailRequest,
        namedPeople: outboxMessage.namedPeople,
      })
      .from(outboxMessage)
      .where(where)
      .orderBy(asc(outboxMessage.id))
      .for('update');
    // payload and email_request are written only from these shapes.
    return rows.map((row) => ({
      ...row,
      payload: row.payload as Record<string, unknown>,
      emailRequest: row.emailRequest as PreparedEmail | null,
    }));
  }

  async lockNotifications({
    userId,
    tx,
  }: LockNamedInput): Promise<NamedNotification[]> {
    return getClient({ db: this.db, tx })
      .select({
        id: notification.id,
        data: notification.data,
        namedPeople: notification.namedPeople,
      })
      .from(notification)
      .where(namesPerson({ column: notification.namedPeople, userId }))
      .orderBy(asc(notification.id))
      .for('update');
  }

  async saveNotification({
    id,
    data,
    namedPeople,
    tx,
  }: SaveNamedNotificationInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(notification)
      .set({ data, namedPeople })
      .where(eq(notification.id, id));
  }
}
