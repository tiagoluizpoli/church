import {
  notification,
  outboxInvitationSubject,
  outboxMessage,
} from '@church/db';
import type { EmailDestination } from '@lunalabs/email';
import type {
  ChannelOutcomes,
  ClaimPendingOutboxMessagesInput,
  DeletedNotificationsOfKinds,
  DeleteNotificationsOfKindsInput,
  DeleteSentOutboxMessagesInput,
  EmptyFailedOutboxMessagesInput,
  FindOutboxEmailDeliveryInput,
  HeldOutboxRow,
  MarkOutboxMessageFailedInput,
  MarkOutboxMessageSentInput,
  RecordOutboxDeliveryFactsInput,
  RecordOutboxEmailDeliveredInput,
  RecordOutboxEmailDestinationConfirmedInput,
  RecordOutboxEmailPreparedInput,
  UndoKeyRowsInput,
} from '@lunalabs/notifications';
import { fromDate, toDate } from '@lunalabs/time';
import {
  and,
  asc,
  eq,
  inArray,
  isNull,
  lt,
  lte,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import type { ChurchId } from '../../domain/branded-ids/church-id';
import type { PreparedEmail } from '../../domain/contracts/infrastructure/email-sender';
import type {
  BillingTransactionalOutboxMessage,
  ChainedInvitationOutboxMessage,
  ChurchBootstrapOutboxMessage,
  EnqueueChurchNotificationInput,
  NotificationOutboxMessage,
  OutboxEmailDelivery,
  OutboxMessage,
  OutboxRepository,
} from '../../domain/contracts/infrastructure/outbox.repository';
import {
  emptiedPayload,
  failureKind,
} from '../../domain/services/notifications/emptied-message';
import type {
  DrizzleOutboxRepositoryInput,
  OutboxMessageRow,
} from './drizzle-outbox.repository.types';
import { currentEmailDeliveryMode } from './drizzle-runtime-configuration.repository';
import { getClient } from './helpers';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/**
 * A row this claim still holds. An account deletion that cleans a row being
 * sent hands it back as pending and drops its claim, and a later worker's
 * claim has a new token, so what the first worker read before (a name, a
 * prepared email) is never written back (spec #1545, section 8, R10).
 */
const heldBy = (claimToken: string) =>
  and(
    eq(outboxMessage.status, 'processing'),
    eq(outboxMessage.claimToken, claimToken),
  );

/** Not emptied (#2076): an emptied row has nothing to send, whoever puts it back to pending. */
const keepsContent = sql`${outboxMessage.payload} ->> 'emptiedAt' IS NULL`;

/**
 * The last try: its claim. A row that failed before claims were recorded, or
 * was superseded unclaimed, has only its last change, which is never earlier.
 */
const lastTriedAt = sql`coalesce(${outboxMessage.claimedAt}, ${outboxMessage.updatedAt})`;

/** The scope's `notification` outbox rows of these kinds: what goes, and what is counted. */
const outboxOfKinds = ({
  scopeId,
  kinds,
}: DeleteNotificationsOfKindsInput<TransactionContext>) =>
  and(
    eq(outboxMessage.churchId, scopeId),
    eq(outboxMessage.kind, 'notification'),
    inArray(sql<string>`${outboxMessage.payload} ->> 'kind'`, [...kinds]),
  );

/** The scope's inbox Notifications of these kinds: what goes, and what is counted. */
const inboxOfKinds = ({
  scopeId,
  kinds,
}: DeleteNotificationsOfKindsInput<TransactionContext>) =>
  and(
    eq(notification.churchId, scopeId),
    inArray(notification.kind, [...kinds]),
  );

export class DrizzleOutboxRepository implements OutboxRepository {
  constructor({ db }: DrizzleOutboxRepositoryInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  async claimPending(
    input: ClaimPendingOutboxMessagesInput<TransactionContext>,
  ): Promise<OutboxMessage[]> {
    const { limit, now, staleBefore, tx } = input;
    const client = getClient({ db: this.db, tx });
    const claimable = await client
      .select({ id: outboxMessage.id })
      .from(outboxMessage)
      .where(
        and(
          keepsContent,
          or(
            and(
              eq(outboxMessage.status, 'pending'),
              lte(outboxMessage.scheduledFor, now),
            ),
            and(
              eq(outboxMessage.status, 'processing'),
              lte(outboxMessage.claimedAt, staleBefore),
            ),
          ),
        ),
      )
      .orderBy(
        asc(outboxMessage.scheduledFor),
        asc(outboxMessage.createdAt),
        asc(outboxMessage.id),
      )
      .limit(limit)
      .for('update', { skipLocked: true });
    if (claimable.length === 0) return [];

    const claimedIds = claimable.map((row) => row.id);
    const rows = await client
      .update(outboxMessage)
      .set({
        status: 'processing',
        claimedAt: now,
        claimToken: sql`gen_random_uuid()`,
        // A reclaimed row counts the lost attempt, so a poison row ends.
        attempts: sql`CASE WHEN ${outboxMessage.status} = 'processing' THEN ${outboxMessage.attempts} + 1 ELSE ${outboxMessage.attempts} END`,
      })
      .where(inArray(outboxMessage.id, claimedIds))
      .returning();
    // RETURNING comes back in storage order; the drainer delivers in claim order.
    const position = (id: string) => claimedIds.indexOf(id);
    return rows
      .sort((a, b) => position(a.id) - position(b.id))
      .map(mapOutboxMessage);
  }

  async markSent(
    input: MarkOutboxMessageSentInput<TransactionContext>,
  ): Promise<boolean> {
    const { id, claimToken, providerMessageId, sentAt, channelOutcomes, tx } =
      input;
    const settled = await getClient({ db: this.db, tx })
      .update(outboxMessage)
      .set({ status: 'sent', providerMessageId, sentAt, channelOutcomes })
      // A handed-back row stays pending, so its cleaned copy is still sent.
      .where(and(eq(outboxMessage.id, id), heldBy(claimToken)))
      .returning({ id: outboxMessage.id });
    return settled.length > 0;
  }

  async markFailed(
    input: MarkOutboxMessageFailedInput<TransactionContext>,
  ): Promise<boolean> {
    const {
      id,
      claimToken,
      lastError,
      attempts,
      status,
      scheduledFor,
      channelOutcomes,
      tx,
    } = input;
    const settled = await getClient({ db: this.db, tx })
      .update(outboxMessage)
      .set({ status, attempts, lastError, scheduledFor, channelOutcomes })
      // A message an account deletion handed back keeps its new retry, so a
      // refused attempt never counts toward the last one (spec #1545).
      .where(and(eq(outboxMessage.id, id), heldBy(claimToken)))
      .returning({ id: outboxMessage.id });
    return settled.length > 0;
  }

  async recordEmailPrepared(
    input: RecordOutboxEmailPreparedInput<TransactionContext, PreparedEmail>,
  ): Promise<OutboxEmailDelivery> {
    const { id, claimToken, email, idempotencyKey, firstAttemptAt, tx } = input;
    const { namedPeople, ...request } = email;
    const [row] = await getClient({ db: this.db, tx })
      .update(outboxMessage)
      .set({
        emailRequest: request,
        ...(namedPeople && {
          namedPeople: sql`${outboxMessage.namedPeople} || ${JSON.stringify(namedPeople)}::jsonb`,
        }),
        emailIdempotencyKey: idempotencyKey,
        emailFirstAttemptAt: toDate({ instant: firstAttemptAt }),
      })
      .where(and(eq(outboxMessage.id, id), heldBy(claimToken)))
      .returning();
    const delivery = row && mapEmailDelivery(row);
    if (!delivery) throw new Error(`Outbox message ${id} was not prepared`);
    return delivery;
  }

  async recordEmailDestinationConfirmed(
    input: RecordOutboxEmailDestinationConfirmedInput<TransactionContext>,
  ): Promise<void> {
    const { id, destination, tx } = input;
    const { emailConfirmedDestinations: confirmed } = outboxMessage;
    const added = JSON.stringify([destination]);
    await getClient({ db: this.db, tx })
      .update(outboxMessage)
      .set({
        emailConfirmedDestinations: sql`CASE WHEN ${confirmed} @> ${added}::jsonb THEN ${confirmed} ELSE ${confirmed} || ${added}::jsonb END`,
      })
      .where(eq(outboxMessage.id, id));
  }

  async recordDeliveryFacts(
    input: RecordOutboxDeliveryFactsInput<TransactionContext>,
  ): Promise<void> {
    const { id, claimToken, facts, tx } = input;
    const recorded = await getClient({ db: this.db, tx })
      .update(outboxMessage)
      .set({
        payload: sql`${outboxMessage.payload} || ${JSON.stringify({ facts })}::jsonb`,
      })
      .where(and(eq(outboxMessage.id, id), heldBy(claimToken)))
      .returning({ id: outboxMessage.id });
    if (recorded.length === 0) {
      throw new Error(`Outbox message ${id} is no longer being sent`);
    }
  }

  async recordEmailDelivered(
    input: RecordOutboxEmailDeliveredInput<TransactionContext>,
  ): Promise<void> {
    const { id, providerMessageId, deliveredAt, tx } = input;
    await getClient({ db: this.db, tx })
      .update(outboxMessage)
      .set({
        providerMessageId,
        emailDeliveredAt: toDate({ instant: deliveredAt }),
      })
      .where(eq(outboxMessage.id, id));
  }

  async enqueueNotification(
    input: EnqueueChurchNotificationInput,
  ): Promise<void> {
    const {
      scopeId,
      payload,
      correlationId,
      scheduledFor,
      undoKey,
      namedPeople,
      tx,
    } = input;
    await getClient({ db: this.db, tx }).insert(outboxMessage).values({
      churchId: scopeId,
      kind: 'notification',
      payload,
      correlationId,
      scheduledFor,
      undoKey,
      namedPeople,
      emailDeliveryMode: currentEmailDeliveryMode,
    });
  }

  async lockByUndoKey(
    input: UndoKeyRowsInput<TransactionContext>,
  ): Promise<HeldOutboxRow[]> {
    const { undoKey, tx } = input;
    // list-order: a row lock; the undo checks every row, in no order
    const rows = await getClient({ db: this.db, tx })
      .select({
        id: outboxMessage.id,
        status: outboxMessage.status,
        scheduledFor: outboxMessage.scheduledFor,
      })
      .from(outboxMessage)
      .where(eq(outboxMessage.undoKey, undoKey))
      .for('update');
    return rows;
  }

  async deleteSentBefore({
    sentBefore,
  }: DeleteSentOutboxMessagesInput): Promise<void> {
    const db = getClient({ db: this.db });
    // Platform maintenance across every Church, like the drain's claim.
    await db
      .delete(outboxMessage)
      .where(
        and(
          eq(outboxMessage.status, 'sent'),
          lt(outboxMessage.sentAt, sentBefore),
          isNull(outboxInvitationSubject(outboxMessage.payload)),
          notExists(
            db
              .select({ id: notification.id })
              .from(notification)
              .where(eq(notification.sourceOutboxId, outboxMessage.id)),
          ),
        ),
      );
  }

  async emptyFailedBefore({
    triedBefore,
    limit,
    at,
  }: EmptyFailedOutboxMessagesInput): Promise<void> {
    // Platform maintenance across every Church, like the drain's claim.
    await getClient({ db: this.db }).transaction(async (client) => {
      const rows = await client
        .select({
          id: outboxMessage.id,
          payload: outboxMessage.payload,
          lastError: outboxMessage.lastError,
        })
        .from(outboxMessage)
        .where(
          and(
            eq(outboxMessage.status, 'failed'),
            sql`${lastTriedAt} < ${triedBefore}::timestamptz`,
            keepsContent,
          ),
        )
        .orderBy(asc(outboxMessage.id))
        .limit(limit)
        // A row somebody else is changing waits for the next run.
        .for('update', { skipLocked: true });
      for (const { id, payload, lastError } of rows) {
        await client
          .update(outboxMessage)
          .set({
            payload: emptiedPayload({ payload, at }),
            lastError: lastError && failureKind({ lastError }),
            emailRequest: null,
            namedPeople: [],
          })
          .where(eq(outboxMessage.id, id));
      }
    });
  }

  async deletePendingByUndoKey(
    input: UndoKeyRowsInput<TransactionContext>,
  ): Promise<void> {
    const { undoKey, tx } = input;
    await getClient({ db: this.db, tx })
      .delete(outboxMessage)
      .where(
        and(
          eq(outboxMessage.undoKey, undoKey),
          eq(outboxMessage.status, 'pending'),
        ),
      );
  }

  async countNotificationsOfKinds(
    input: DeleteNotificationsOfKindsInput<TransactionContext>,
  ): Promise<DeletedNotificationsOfKinds> {
    const db = getClient({ db: this.db, tx: input.tx });
    return {
      outboxMessages: await db.$count(outboxMessage, outboxOfKinds(input)),
      notifications: await db.$count(notification, inboxOfKinds(input)),
    };
  }

  async deleteNotificationsOfKinds(
    input: DeleteNotificationsOfKindsInput<TransactionContext>,
  ): Promise<DeletedNotificationsOfKinds> {
    const db = getClient({ db: this.db, tx: input.tx });
    // First: an inbox insert in flight holds its source row FOR SHARE, so this
    // waits for it to commit, and the delete below then sees its Notification.
    const outboxMessages = await db
      .delete(outboxMessage)
      .where(outboxOfKinds(input))
      .returning({ id: outboxMessage.id });
    const notifications = await db
      .delete(notification)
      .where(inboxOfKinds(input))
      .returning({ id: notification.id });
    return {
      outboxMessages: outboxMessages.length,
      notifications: notifications.length,
    };
  }

  async findEmailDelivery(
    input: FindOutboxEmailDeliveryInput<TransactionContext>,
  ): Promise<OutboxEmailDelivery | null> {
    const { id, tx } = input;
    // list-order: one outbox message by primary key
    const [row] = await getClient({ db: this.db, tx })
      .select()
      .from(outboxMessage)
      .where(eq(outboxMessage.id, id));
    return (row && mapEmailDelivery(row)) ?? null;
  }
}

/**
 * `payload` is jsonb — its shape is only as trustworthy as whatever enqueued
 * it. Branching on `kind` narrows the return type to one exact member of the
 * union, so the only cast left is `payload`, one kind at a time, rather than
 * a single cast over the whole object.
 */
function mapOutboxMessage(row: OutboxMessageRow): OutboxMessage {
  if (!row.claimToken)
    throw new Error(`Outbox message ${row.id} is not claimed`);
  const base = {
    id: row.id,
    claimToken: row.claimToken,
    scopeId: row.churchId as ChurchId,
    status: row.status,
    attempts: row.attempts,
    scheduledFor: row.scheduledFor,
    lastError: row.lastError ?? undefined,
    providerMessageId: row.providerMessageId ?? undefined,
    correlationId: row.correlationId,
    sentAt: row.sentAt ?? undefined,
    emailDelivery: mapEmailDelivery(row),
  };

  switch (row.kind) {
    case 'invitation.chained':
      return {
        ...base,
        kind: row.kind,
        payload: row.payload as ChainedInvitationOutboxMessage['payload'],
      };
    case 'invitation.church-bootstrap':
      return {
        ...base,
        kind: row.kind,
        payload: row.payload as ChurchBootstrapOutboxMessage['payload'],
      };
    case 'notification':
      return {
        ...base,
        kind: row.kind,
        payload: row.payload as NotificationOutboxMessage['payload'],
        channelOutcomes: (row.channelOutcomes ?? {}) as ChannelOutcomes,
      };
    case 'billing.transactional':
      return {
        ...base,
        kind: row.kind,
        payload: row.payload as BillingTransactionalOutboxMessage['payload'],
      };
  }
}

/** `email_request` is jsonb written only by `recordEmailPrepared`, from a
 * JSON-safe `PreparedEmail`, so the read-back is that same shape. */
function mapEmailDelivery(
  row: OutboxMessageRow,
): OutboxEmailDelivery | undefined {
  const { emailRequest, emailIdempotencyKey, emailFirstAttemptAt } = row;
  if (!emailRequest || !emailIdempotencyKey || !emailFirstAttemptAt) {
    return undefined;
  }
  return {
    email: emailRequest as PreparedEmail,
    idempotencyKey: emailIdempotencyKey,
    firstAttemptAt: fromDate({ date: emailFirstAttemptAt }),
    deliveredAt: row.emailDeliveredAt
      ? fromDate({ date: row.emailDeliveredAt })
      : undefined,
    frozenMode: row.emailDeliveryMode ?? undefined,
    // Written only by recordEmailDestinationConfirmed, from EmailDestination values.
    confirmedDestinations: row.emailConfirmedDestinations as EmailDestination[],
  };
}
