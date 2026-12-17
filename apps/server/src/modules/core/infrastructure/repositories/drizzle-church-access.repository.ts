import {
  church,
  grantChurchAdmin,
  identityAudit,
  member,
  revokeChurchAdmin,
} from '@church/db';
import { and, count, eq } from 'drizzle-orm';
import { UserId } from '../../domain/branded-ids/user-id';
import type {
  ChurchAccessRepository,
  ChurchAccessTarget,
  CountChurchAdminsInput,
  FindChurchAccessTargetInput,
  LockChurchAccessInput,
  SaveChurchAccessChangeInput,
} from '../../domain/contracts/infrastructure/church-access.repository';
import { isChurchAdmin, isChurchOwner } from './access-conditions';
import type { DrizzleChurchAccessRepositoryInput } from './drizzle-church-access.repository.types';
import { getClient } from './helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** Church access as an Admin grant, audited in `identity_audit`. */
export class DrizzleChurchAccessRepository implements ChurchAccessRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleChurchAccessRepositoryInput) {
    this.db = db;
  }

  async lockChurch({ churchId, tx }: LockChurchAccessInput): Promise<void> {
    // NO KEY UPDATE serializes access changes without blocking the Church's FK inserts (KEY SHARE).
    // list-order: locks one church by primary key; no rows read
    await getClient({ db: this.db, tx })
      .select({ id: church.id })
      .from(church)
      .where(eq(church.id, churchId))
      .for('no key update');
  }

  async findTarget({
    churchId,
    memberId,
    tx,
  }: FindChurchAccessTargetInput): Promise<ChurchAccessTarget | undefined> {
    // list-order: one member by primary key
    const [row] = await getClient({ db: this.db, tx })
      .select({
        userId: member.userId,
        isAdmin: isChurchAdmin({ userId: member.userId, churchId }),
        isOwner: isChurchOwner({ userId: member.userId, churchId }),
      })
      .from(member)
      .where(and(eq(member.id, memberId), eq(member.organizationId, churchId)));
    if (!row) return undefined;
    return {
      memberId,
      userId: UserId.from(row.userId),
      accessLevel: row.isAdmin ? 'admin' : 'member',
      isOwner: row.isOwner,
    };
  }

  async countAdmins({ churchId, tx }: CountChurchAdminsInput): Promise<number> {
    const [row] = await getClient({ db: this.db, tx })
      .select({ admins: count() })
      .from(member)
      .where(
        and(
          eq(member.organizationId, churchId),
          isChurchAdmin({ userId: member.userId, churchId }),
        ),
      );
    return row?.admins ?? 0;
  }

  async saveChange({
    churchId,
    actorId,
    target,
    accessLevel,
    correlationId,
    changedAt,
    tx,
  }: SaveChurchAccessChangeInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    const person = { db, churchId, userId: target.userId };
    if (accessLevel === 'admin') await grantChurchAdmin(person);
    else await revokeChurchAdmin(person);
    await db.insert(identityAudit).values({
      churchId,
      actorId,
      subjectId: target.userId,
      action: 'church_access_changed',
      details: {
        churchMembershipId: target.memberId,
        before: target.accessLevel,
        after: accessLevel,
      },
      correlationId,
      timestamp: changedAt,
    });
  }
}
