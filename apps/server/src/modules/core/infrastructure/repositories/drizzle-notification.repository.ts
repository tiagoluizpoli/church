import { notification, outboxMessage, user } from '@church/db';
import {
  type CountUnreadNotificationsInput,
  type CreateNotificationInput,
  decodeNotificationCursor,
  encodeNotificationCursor,
  type ListNotificationsInput,
  type MarkAllNotificationsReadInput,
  type MarkNotificationReadInput,
  type NotificationOwner,
  type NotificationPage,
} from '@lunalabs/notifications';
import { nowAsDate } from '@lunalabs/time';
import {
  and,
  arrayContains,
  count,
  desc,
  eq,
  inArray,
  isNull,
  lt,
  or,
  sql,
} from 'drizzle-orm';
import type { NotificationRepository } from '../../domain/contracts/infrastructure/notification.repository';
import type {
  InboxKinds,
  NotificationPayload,
} from '../../domain/notification-kinds';
import { mapNotification } from '../mappers/notification.mapper';
import type {
  DrizzleNotificationRepositoryInput,
  ScopeMidnightInput,
} from './drizzle-notification.repository.types';
import { getClient } from './helpers';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** Midnight opening a calendar day in the scope's (the Church's) own timezone. */
function scopeMidnight({ day, timeZone }: ScopeMidnightInput) {
  return sql`(${day}::date::timestamp at time zone ${timeZone ?? null})`;
}

/** The recipient is the row's User, the scope its Church. */
function ownedBy({ recipientId, scopeId }: NotificationOwner) {
  return and(
    eq(notification.userId, recipientId),
    eq(notification.churchId, scopeId),
  );
}

export class DrizzleNotificationRepository implements NotificationRepository {
  private readonly db: AnyDrizzleDb;
  private readonly inboxKinds: InboxKinds;

  constructor({ db, inboxKinds }: DrizzleNotificationRepositoryInput) {
    this.db = db;
    this.inboxKinds = inboxKinds;
  }

  async create({
    recipientId,
    scopeId,
    payload,
    tags,
    sourceOutboxId,
    claimToken,
    createdAt,
    tx,
  }: CreateNotificationInput<NotificationPayload, TransactionContext>) {
    const row = await getClient({ db: this.db, tx }).transaction(
      async (client) => {
        // The recipient before the message, the order an account deletion
        // takes them in, so deleting the recipient never deadlocks with this.
        // list-order: one User by primary key
        await client
          .select({ id: user.id })
          .from(user)
          .where(eq(user.id, recipientId))
          .for('key share');
        // Held until the insert commits: an account deletion cleaning the
        // message waits, or has already handed it back (spec #1545).
        // list-order: one outbox message by primary key
        const [source] = await client
          .select({
            status: outboxMessage.status,
            claimToken: outboxMessage.claimToken,
            namedPeople: outboxMessage.namedPeople,
          })
          .from(outboxMessage)
          .where(eq(outboxMessage.id, sourceOutboxId))
          .for('share');
        if (
          source &&
          (source.status !== 'processing' || source.claimToken !== claimToken)
        ) {
          throw new Error(`Outbox message ${sourceOutboxId} is not being sent`);
        }
        const [inserted] = await client
          .insert(notification)
          .values({
            userId: recipientId,
            churchId: scopeId,
            kind: payload.kind,
            data: payload.data,
            // The package's tags are the Ministries the notice names.
            ministryIds: tags,
            namedPeople: source?.namedPeople ?? [],
            sourceOutboxId,
            createdAt,
          })
          .onConflictDoNothing({ target: notification.sourceOutboxId })
          .returning();
        return (
          inserted ??
          // list-order: one notification per source outbox message (unique)
          (
            await client
              .select()
              .from(notification)
              .where(eq(notification.sourceOutboxId, sourceOutboxId))
          )[0]
        );
      },
    );
    if (!row) throw new Error('Notification insert failed');
    return mapNotification({ row, inboxKinds: this.inboxKinds });
  }

  async list({
    recipientId,
    scopeId,
    cursor,
    limit,
    unread,
    kinds,
    tag,
    from,
    to,
    timeZone,
    tx,
  }: ListNotificationsInput<TransactionContext>): Promise<
    NotificationPage<NotificationPayload>
  > {
    const position = cursor ? decodeNotificationCursor({ cursor }) : undefined;
    if (cursor && !position) throw new Error('Invalid Notification cursor');

    const rows = await getClient({ db: this.db, tx })
      .select()
      .from(notification)
      .where(
        and(
          ownedBy({ recipientId, scopeId }),
          unread ? isNull(notification.readAt) : undefined,
          kinds ? inArray(notification.kind, [...kinds]) : undefined,
          tag ? arrayContains(notification.ministryIds, [tag]) : undefined,
          from
            ? sql`${notification.createdAt} >= ${scopeMidnight({ day: from, timeZone })}`
            : undefined,
          to
            ? sql`${notification.createdAt} < ${scopeMidnight({ day: sql`(${to}::date + 1)`, timeZone })}`
            : undefined,
          position
            ? or(
                lt(notification.createdAt, position.createdAt),
                and(
                  eq(notification.createdAt, position.createdAt),
                  sql`${notification.id} < ${position.id}`,
                ),
              )
            : undefined,
        ),
      )
      .orderBy(desc(notification.createdAt), desc(notification.id))
      .limit(limit + 1);

    const pageRows = rows.slice(0, limit);
    const items = pageRows.map((row) =>
      mapNotification({ row, inboxKinds: this.inboxKinds }),
    );
    const last = pageRows.at(-1);
    return {
      items,
      nextCursor:
        rows.length > limit && last
          ? encodeNotificationCursor({
              createdAt: last.createdAt,
              id: last.id,
            })
          : undefined,
    };
  }

  async countUnread({
    recipientId,
    scopeId,
    tx,
  }: CountUnreadNotificationsInput<TransactionContext>): Promise<number> {
    const [row] = await getClient({ db: this.db, tx })
      .select({ count: count() })
      .from(notification)
      .where(
        and(ownedBy({ recipientId, scopeId }), isNull(notification.readAt)),
      );
    return row?.count ?? 0;
  }

  async markRead({
    recipientId,
    scopeId,
    notificationId,
    tx,
  }: MarkNotificationReadInput<TransactionContext>): Promise<boolean> {
    const [row] = await getClient({ db: this.db, tx })
      .update(notification)
      .set({ readAt: sql`coalesce(${notification.readAt}, ${nowAsDate()})` })
      .where(
        and(
          eq(notification.id, notificationId),
          ownedBy({ recipientId, scopeId }),
        ),
      )
      .returning({ id: notification.id });
    return row !== undefined;
  }

  async markAllRead({
    recipientId,
    scopeId,
    tx,
  }: MarkAllNotificationsReadInput<TransactionContext>): Promise<number> {
    const result = await getClient({ db: this.db, tx })
      .update(notification)
      .set({ readAt: nowAsDate() })
      .where(
        and(ownedBy({ recipientId, scopeId }), isNull(notification.readAt)),
      );
    return result.rowCount ?? 0;
  }
}
