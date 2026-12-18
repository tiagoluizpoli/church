import {
  church,
  grantChurchAdmin,
  grantChurchRole,
  identityAudit,
  member,
  revokeChurchAdmin,
  revokeChurchRole,
} from '@church/db';
import { and, eq } from 'drizzle-orm';
import { UserId } from '../../domain/branded-ids/user-id';
import type {
  ChurchAccessRepository,
  ChurchAccessTarget,
  FindChurchAccessTargetInput,
  LockChurchAccessInput,
  SaveAccessRoleChangeInput,
  SaveChurchAccessChangeInput,
} from '../../domain/contracts/infrastructure/church-access.repository';
import {
  churchRolesHeld,
  isChurchAdmin,
  isChurchOwner,
} from './access-conditions';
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
        churchRoles: churchRolesHeld({ userId: member.userId, churchId }),
      })
      .from(member)
      .where(and(eq(member.id, memberId), eq(member.organizationId, churchId)));
    if (!row) return undefined;
    return {
      memberId,
      userId: UserId.from(row.userId),
      accessLevel: row.isAdmin ? 'admin' : 'member',
      isOwner: row.isOwner,
      churchRoles: row.churchRoles,
    };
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

  async saveRoleChange({
    churchId,
    actorId,
    target,
    role,
    granted,
    correlationId,
    changedAt,
    tx,
  }: SaveAccessRoleChangeInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    const person = { db, churchId, userId: target.userId };
    // Administrador goes through the writer that knows a Church's first Owner.
    if (role === 'admin') {
      await (granted ? grantChurchAdmin(person) : revokeChurchAdmin(person));
    } else {
      const write = granted ? grantChurchRole : revokeChurchRole;
      await write({ ...person, role });
    }
    await db.insert(identityAudit).values({
      churchId,
      actorId,
      subjectId: target.userId,
      action: granted ? 'access_role_granted' : 'access_role_revoked',
      details: {
        churchMembershipId: target.memberId,
        role,
        ministryId: null,
      },
      correlationId,
      timestamp: changedAt,
    });
  }
}
