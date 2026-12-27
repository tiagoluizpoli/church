import {
  church,
  identityAudit,
  member,
  ownershipTransfer,
  transferChurchOwner,
  user,
} from '@church/db';
import { fromDate, toDate } from '@lunalabs/time';
import { and, asc, eq, exists, isNull, lte, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { ChurchId } from '../../domain/branded-ids/church-id';
import { UserId } from '../../domain/branded-ids/user-id';
import type {
  DueOwnershipTransfer,
  FindDueOwnershipTransfersInput,
  FindOwnershipTransferInput,
  FindOwnershipTransferNoticeInput,
  FindOwnershipTransferPartiesInput,
  FindOwnershipTransferReceiverInput,
  FindPendingOwnershipTransferInput,
  FindReassignmentPeopleInput,
  OwnershipTransferNotice,
  OwnershipTransferParties,
  OwnershipTransferReceiver,
  OwnershipTransferRepository,
  ReassignmentPeople,
  SaveOwnershipTransferCancellationInput,
  SaveOwnershipTransferCompletionInput,
  SaveOwnershipTransferStartInput,
} from '../../domain/contracts/infrastructure/ownership-transfer.repository';
import type { OwnershipTransfer } from '../../domain/entities/ownership-transfer';
import { holdsChurchRole, isChurchOwner } from './access-conditions';
import type {
  DrizzleOwnershipTransferRepositoryInput,
  OwnershipTransferRow,
  WriteOwnershipTransferAuditInput,
} from './drizzle-ownership-transfer.repository.types';
import { getClient } from './helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const isPending = and(
  isNull(ownershipTransfer.completedAt),
  isNull(ownershipTransfer.cancelledAt),
);

/**
 * Undefined once a party deleted their account (spec #1545): only a closed
 * transfer can lose one, since a pending one is cancelled first, and a closed
 * transfer without its party acts on nobody.
 */
function toEntity(row: OwnershipTransferRow): OwnershipTransfer | undefined {
  const { requestedById, receiverId } = row;
  if (requestedById === null || receiverId === null) return undefined;
  return {
    id: row.id,
    churchId: ChurchId.from(row.churchId),
    requestedById: UserId.from(requestedById),
    receiverId: UserId.from(receiverId),
    effectiveAt: fromDate({ date: row.effectiveAt }),
    isPending: row.completedAt === null && row.cancelledAt === null,
  };
}

/** Ownership Transfers, each step audited in `identity_audit`. */
export class DrizzleOwnershipTransferRepository
  implements OwnershipTransferRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleOwnershipTransferRepositoryInput) {
    this.db = db;
  }

  async findById({
    churchId,
    transferId,
    tx,
  }: FindOwnershipTransferInput): Promise<OwnershipTransfer | undefined> {
    // list-order: one transfer by primary key
    const [row] = await getClient({ db: this.db, tx })
      .select()
      .from(ownershipTransfer)
      .where(
        and(
          eq(ownershipTransfer.id, transferId),
          eq(ownershipTransfer.churchId, churchId),
        ),
      );
    return row && toEntity(row);
  }

  async findPending({
    churchId,
    tx,
  }: FindPendingOwnershipTransferInput): Promise<
    OwnershipTransfer | undefined
  > {
    // list-order: at most one pending per Church (partial unique index)
    const [row] = await getClient({ db: this.db, tx })
      .select()
      .from(ownershipTransfer)
      .where(and(eq(ownershipTransfer.churchId, churchId), isPending));
    return row && toEntity(row);
  }

  async findReceiver({
    churchId,
    receiverId,
  }: FindOwnershipTransferReceiverInput): Promise<
    OwnershipTransferReceiver | undefined
  > {
    const [row] = await this.db
      .select({ memberId: member.id, name: user.name })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(
        and(eq(member.organizationId, churchId), eq(member.userId, receiverId)),
      )
      .orderBy(asc(member.id))
      .limit(1);
    return row;
  }

  async findNotice({
    churchId,
    transferId,
  }: FindOwnershipTransferNoticeInput): Promise<
    OwnershipTransferNotice | undefined
  > {
    const requester = alias(user, 'ownership_transfer_requester');
    const receiver = alias(user, 'ownership_transfer_receiver');
    // list-order: one transfer by primary key, and at most one membership per person
    const [row] = await this.db
      .select({
        // Either person may have deleted their account since (spec #1545).
        requestedById: requester.id,
        requesterName: requester.name,
        receiverName: receiver.name,
        receiverMemberId: member.id,
        effectiveAt: ownershipTransfer.effectiveAt,
        cancelReason: ownershipTransfer.cancelReason,
      })
      .from(ownershipTransfer)
      .leftJoin(requester, eq(requester.id, ownershipTransfer.requestedById))
      .leftJoin(receiver, eq(receiver.id, ownershipTransfer.receiverId))
      .leftJoin(
        member,
        and(
          eq(member.organizationId, ownershipTransfer.churchId),
          eq(member.userId, ownershipTransfer.receiverId),
        ),
      )
      .where(
        and(
          eq(ownershipTransfer.id, transferId),
          eq(ownershipTransfer.churchId, churchId),
        ),
      );
    return (
      row && {
        ...row,
        requestedById: row.requestedById
          ? UserId.from(row.requestedById)
          : null,
        effectiveAt: fromDate({ date: row.effectiveAt }),
      }
    );
  }

  async findDue({
    dueAt,
    limit,
    afterId,
  }: FindDueOwnershipTransfersInput): Promise<DueOwnershipTransfer[]> {
    // The database compares the rows, so no precision is lost on the way here.
    const past = afterId
      ? sql`(${ownershipTransfer.effectiveAt}, ${ownershipTransfer.id}) > (select last_one.effective_at, last_one.id from ${ownershipTransfer} as last_one where last_one.id = ${afterId})`
      : undefined;
    const dueDate = toDate({ instant: dueAt });
    const rows = await this.db
      .select({
        id: ownershipTransfer.id,
        churchId: ownershipTransfer.churchId,
      })
      .from(ownershipTransfer)
      .where(and(isPending, lte(ownershipTransfer.effectiveAt, dueDate), past))
      .orderBy(asc(ownershipTransfer.effectiveAt), asc(ownershipTransfer.id))
      .limit(limit);
    return rows.map(({ id, churchId }) => ({
      id,
      churchId: ChurchId.from(churchId),
    }));
  }

  async findParties({
    transfer,
    tx,
  }: FindOwnershipTransferPartiesInput): Promise<OwnershipTransferParties> {
    const { churchId, requestedById, receiverId } = transfer;
    const db = getClient({ db: this.db, tx });
    // list-order: one church by primary key
    const [parties] = await db
      .select({
        requesterIsOwner: isChurchOwner({ userId: requestedById, churchId }),
        receiverIsAdmin: holdsChurchRole({
          userId: receiverId,
          churchId,
          roles: ['admin'],
        }),
        receiverIsMember: exists(
          db
            .select({ one: sql`1` })
            .from(member)
            .where(
              and(
                eq(member.organizationId, churchId),
                eq(member.userId, receiverId),
              ),
            ),
        ).mapWith(Boolean),
      })
      .from(church)
      .where(eq(church.id, churchId));
    if (!parties) throw new Error('The transfer names a missing Church.');
    return parties;
  }

  async findReassignmentPeople({
    churchId,
    email,
    tx,
  }: FindReassignmentPeopleInput): Promise<ReassignmentPeople> {
    const person = { userId: member.userId, churchId };
    const isOwner = isChurchOwner(person);
    const hasEmail = sql<boolean>`lower(${user.email}) = lower(${email})`;
    const rows = await getClient({ db: this.db, tx })
      .select({
        userId: member.userId,
        name: user.name,
        email: user.email,
        isOwner,
        isAdmin: holdsChurchRole({ ...person, roles: ['admin'] }),
        hasEmail: hasEmail.mapWith(Boolean),
      })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(and(eq(member.organizationId, churchId), or(isOwner, hasEmail)))
      .orderBy(asc(member.id));
    const people = rows.map((row) => ({
      ...row,
      userId: UserId.from(row.userId),
    }));
    return {
      owner: people.find((row) => row.isOwner),
      receiver: people.find((row) => row.hasEmail),
    };
  }

  async saveStart({
    churchId,
    requestedById,
    receiverId,
    actorId,
    requestedAt,
    effectiveAt,
    tx,
  }: SaveOwnershipTransferStartInput): Promise<OwnershipTransfer> {
    const db = getClient({ db: this.db, tx });
    const at = toDate({ instant: requestedAt });
    const [row] = await db
      .insert(ownershipTransfer)
      .values({
        churchId,
        requestedById,
        receiverId,
        requestedAt: at,
        effectiveAt: toDate({ instant: effectiveAt }),
      })
      .returning();
    if (!row) throw new Error('The transfer was not stored.');
    const transfer = toEntity(row);
    if (!transfer) throw new Error('The transfer was stored without a party.');
    const action = 'ownership_transfer_started';
    await this.writeAudit({
      db,
      transfer,
      actorId,
      action,
      at,
    });
    return transfer;
  }

  async saveCompletion({
    transfer,
    receiverIsAdmin,
    actorId,
    completedAt,
    tx,
  }: SaveOwnershipTransferCompletionInput): Promise<void> {
    const { id, churchId, requestedById, receiverId } = transfer;
    const db = getClient({ db: this.db, tx });
    const at = toDate({ instant: completedAt });
    await transferChurchOwner({
      db,
      churchId,
      fromUserId: requestedById,
      toUserId: receiverId,
    });
    await db
      .update(ownershipTransfer)
      .set({ completedAt: at })
      .where(eq(ownershipTransfer.id, id));
    await this.writeAudit({
      db,
      transfer,
      actorId,
      action: 'ownership_transfer_completed',
      at,
      facts: { receiverLostAdmin: receiverIsAdmin },
    });
  }

  async saveCancellation({
    transfer,
    actorId,
    reason,
    cancelledAt,
    tx,
  }: SaveOwnershipTransferCancellationInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    const at = toDate({ instant: cancelledAt });
    await db
      .update(ownershipTransfer)
      .set({ cancelledAt: at, cancelReason: reason })
      .where(eq(ownershipTransfer.id, transfer.id));
    await this.writeAudit({
      db,
      transfer,
      actorId,
      action: 'ownership_transfer_cancelled',
      at,
      facts: { cancelReason: reason },
    });
  }

  /** The transfer's id ties its rows together, whichever request or run wrote them. */
  private async writeAudit({
    db,
    transfer,
    actorId,
    action,
    at,
    facts,
  }: WriteOwnershipTransferAuditInput): Promise<void> {
    const { id, churchId, receiverId, effectiveAt } = transfer;
    await db.insert(identityAudit).values({
      churchId,
      actorId,
      subjectId: receiverId,
      action,
      details: { ownershipTransferId: id, effectiveAt, ...facts },
      correlationId: id,
      timestamp: at,
    });
  }
}
