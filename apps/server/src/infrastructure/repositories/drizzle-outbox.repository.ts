import {
  ministryInvitation,
  notification,
  outboxInvitationSubject,
  outboxMessage,
} from '@church/db';
import type { EmailDestination } from '@lunalabs/email';
import { fromDate, toDate } from '@lunalabs/time';
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  lt,
  lte,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import type { ChurchId } from '../../domain/branded-ids';
import type { PreparedEmail } from '../../domain/contracts/infrastructure/email-sender';
import type {
  ChainedInvitationOutboxMessage,
  ChannelOutcomes,
  ChurchBootstrapOutboxMessage,
  ClaimPendingOutboxMessagesInput,
  DeleteSentOutboxMessagesInput,
  EnqueueNotificationOutboxMessageInput,
  FindLatestOutboxStatusForMinistryInvitationInput,
  FindOutboxEmailDeliveryInput,
  HeldOutboxRow,
  MarkOutboxMessageFailedInput,
  MarkOutboxMessageSentInput,
  NotificationOutboxMessage,
  OutboxEmailDelivery,
  OutboxMessage,
  OutboxMessageStatus,
  OutboxRepository,
  RecordOutboxDeliveryFactsInput,
  RecordOutboxEmailDeliveredInput,
  RecordOutboxEmailDestinationConfirmedInput,
  RecordOutboxEmailPreparedInput,
  UndoKeyRowsInput,
} from '../../domain/contracts/infrastructure/outbox.repository';
import type { AnyDrizzleDb } from './drizzle-db.types';
import type {
  DrizzleOutboxRepositoryInput,
  OutboxMessageRow,
} from './drizzle-outbox.repository.types';
import { currentEmailDeliveryMode } from './drizzle-runtime-configuration.repository';
import { getClient, withChurchIsolation } from './helpers';

export class DrizzleOutboxRepository implements OutboxRepository {
  constructor({ db }: DrizzleOutboxRepositoryInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  async claimPending(
    input: ClaimPendingOutboxMessagesInput,
  ): Promise<OutboxMessage[]> {
    const { limit, now, staleBefore, tx } = input;
    const client = getClient({ db: this.db, tx });
    const claimable = await client
      .select({ id: outboxMessage.id })
      .from(outboxMessage)
      .where(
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

  async markSent(input: MarkOutboxMessageSentInput): Promise<void> {
    const { id, providerMessageId, sentAt, channelOutcomes, tx } = input;
    await getClient({ db: this.db, tx })
      .update(outboxMessage)
      .set({ status: 'sent', providerMessageId, sentAt, channelOutcomes })
      .where(eq(outboxMessage.id, id));
  }

  async markFailed(input: MarkOutboxMessageFailedInput): Promise<void> {
    const {
      id,
      lastError,
      attempts,
      status,
      scheduledFor,
      channelOutcomes,
      tx,
    } = input;
    await getClient({ db: this.db, tx })
      .update(outboxMessage)
      .set({ status, attempts, lastError, scheduledFor, channelOutcomes })
      .where(eq(outboxMessage.id, id));
  }

  async recordEmailPrepared(
    input: RecordOutboxEmailPreparedInput,
  ): Promise<OutboxEmailDelivery> {
    const { id, email, idempotencyKey, firstAttemptAt, tx } = input;
    const [row] = await getClient({ db: this.db, tx })
      .update(outboxMessage)
      .set({
        emailRequest: email,
        emailIdempotencyKey: idempotencyKey,
        emailFirstAttemptAt: toDate({ instant: firstAttemptAt }),
      })
      .where(eq(outboxMessage.id, id))
      .returning();
    const delivery = row && mapEmailDelivery(row);
    if (!delivery) throw new Error(`Outbox message ${id} was not prepared`);
    return delivery;
  }

  async recordEmailDestinationConfirmed(
    input: RecordOutboxEmailDestinationConfirmedInput,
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
    input: RecordOutboxDeliveryFactsInput,
  ): Promise<void> {
    const { id, facts, tx } = input;
    await getClient({ db: this.db, tx })
      .update(outboxMessage)
      .set({
        payload: sql`${outboxMessage.payload} || ${JSON.stringify({ facts })}::jsonb`,
      })
      .where(eq(outboxMessage.id, id));
  }

  async recordEmailDelivered(
    input: RecordOutboxEmailDeliveredInput,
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
    input: EnqueueNotificationOutboxMessageInput,
  ): Promise<void> {
    const { churchId, payload, correlationId, scheduledFor, undoKey, tx } =
      input;
    await getClient({ db: this.db, tx }).insert(outboxMessage).values({
      churchId,
      kind: 'notification',
      payload,
      correlationId,
      scheduledFor,
      undoKey,
      emailDeliveryMode: currentEmailDeliveryMode,
    });
  }

  async lockByUndoKey(input: UndoKeyRowsInput): Promise<HeldOutboxRow[]> {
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

  async deletePendingByUndoKey(input: UndoKeyRowsInput): Promise<void> {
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

  async findEmailDelivery(
    input: FindOutboxEmailDeliveryInput,
  ): Promise<OutboxEmailDelivery | null> {
    const { id, tx } = input;
    // list-order: one outbox message by primary key
    const [row] = await getClient({ db: this.db, tx })
      .select()
      .from(outboxMessage)
      .where(eq(outboxMessage.id, id));
    return (row && mapEmailDelivery(row)) ?? null;
  }

  async findLatestStatusForMinistryInvitation(
    input: FindLatestOutboxStatusForMinistryInvitationInput,
  ): Promise<OutboxMessageStatus | null> {
    const { churchId, ministryInvitationId, tx } = input;
    const [row] = await getClient({ db: this.db, tx })
      .select({ status: outboxMessage.status })
      .from(outboxMessage)
      .where(
        and(
          withChurchIsolation({ table: outboxMessage, churchId }),
          or(
            and(
              eq(outboxMessage.kind, 'invitation.chained'),
              sql`${outboxMessage.payload} ->> 'ministryInvitationId' = ${ministryInvitationId}`,
            ),
            and(
              eq(outboxMessage.kind, 'notification'),
              sql`${outboxMessage.payload} ->> 'kind' = 'ministry_invitation'`,
              sql`${outboxMessage.payload} -> 'data' ->> 'ministryInvitationId' = ${ministryInvitationId}`,
            ),
            // An admin-upgraded pair is delivered by its Church offer's one T1.
            and(
              eq(outboxMessage.kind, 'invitation.church-bootstrap'),
              sql`${outboxMessage.payload} ->> 'churchInvitationId' IN (SELECT ${ministryInvitation.churchInvitationId} FROM ${ministryInvitation} WHERE ${ministryInvitation.id}::text = ${ministryInvitationId})`,
            ),
          ),
        ),
      )
      .orderBy(desc(outboxMessage.createdAt), desc(outboxMessage.id))
      .limit(1);
    return row?.status ?? null;
  }
}

/**
 * `payload` is jsonb — its shape is only as trustworthy as whatever enqueued
 * it. Branching on `kind` narrows the return type to one exact member of the
 * union, so the only cast left is `payload`, one kind at a time, rather than
 * a single cast over the whole object.
 */
function mapOutboxMessage(row: OutboxMessageRow): OutboxMessage {
  const base = {
    id: row.id,
    churchId: row.churchId as ChurchId,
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
