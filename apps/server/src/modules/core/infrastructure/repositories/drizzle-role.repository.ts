import { role } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { toDate } from '@lunalabs/time';
import { and, asc, count, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { MinistryId } from '../../domain/branded-ids/ministry-id';
import type {
  ArchiveRoleRecordInput,
  CountActiveRolesByMinistryInput,
  CreateRoleRecordInput,
  GetRoleByIdInput,
  ListRolesByIdsInput,
  ListRolesByMinistryInput,
  LockActiveRoleForArchiveInput,
  LockActiveRolesForUseInput,
  RenameRoleRecordInput,
  RoleRepository,
} from '../../domain/contracts/infrastructure/role.repository';
import type { Role } from '../../domain/entities/role';
import { RoleNameInUseError } from '../../domain/errors/role-name-in-use';
import { mapRole } from '../mappers/role.mapper';
import type {
  ActiveInMinistryInput,
  DrizzleRoleRepositoryInput,
  RefuseNameInUseInput,
} from './drizzle-role.repository.types';
import {
  getClient,
  isValidUuid,
  nameOrder,
  withChurchIsolation,
} from './helpers';
import { isUniqueViolation } from './unique-violation';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const ACTIVE_NAME_CONSTRAINT = 'role_ministry_active_name_idx';

/** The active-name index refusal, including races, as the domain conflict. */
async function refuseNameInUse<T>({
  write,
}: RefuseNameInUseInput<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    if (isUniqueViolation({ error, constraint: ACTIVE_NAME_CONSTRAINT })) {
      throw new RoleNameInUseError();
    }
    throw error;
  }
}

function activeInMinistry({ churchId, ministryId }: ActiveInMinistryInput) {
  return and(
    withChurchIsolation({ table: role, churchId }),
    eq(role.ministryId, ministryId),
    isNull(role.archivedAt),
  );
}

export class DrizzleRoleRepository implements RoleRepository {
  constructor({ db }: DrizzleRoleRepositoryInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  async getById({ churchId, id, tx }: GetRoleByIdInput): Promise<Role> {
    if (!isValidUuid(id)) {
      throw new NotFoundError(`Role not found: ${id}`);
    }
    const db = getClient({ db: this.db, tx });
    // list-order: one role by primary key
    const [row] = await db
      .select()
      .from(role)
      .where(
        and(eq(role.id, id), withChurchIsolation({ table: role, churchId })),
      );
    if (!row) throw new NotFoundError(`Role not found: ${id}`);
    return mapRole(row);
  }

  async listByIds({
    churchId,
    roleIds,
    tx,
  }: ListRolesByIdsInput): Promise<Role[]> {
    if (roleIds.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .select()
      .from(role)
      .where(
        and(
          inArray(role.id, roleIds),
          withChurchIsolation({ table: role, churchId }),
        ),
      )
      .orderBy(asc(role.name), asc(role.id));
    return rows.map(mapRole);
  }

  async listByMinistry({
    churchId,
    ministryId,
    tx,
  }: ListRolesByMinistryInput): Promise<Role[]> {
    const rows = await getClient({ db: this.db, tx })
      .select()
      .from(role)
      .where(
        and(
          withChurchIsolation({ table: role, churchId }),
          eq(role.ministryId, ministryId),
        ),
      )
      // As `localeCompare` reads: the builder lists a volunteer's Roles in this order.
      .orderBy(asc(nameOrder({ name: role.name })), asc(role.id));
    return rows.map(mapRole);
  }

  async listActiveByMinistry({
    churchId,
    ministryId,
    tx,
  }: ListRolesByMinistryInput): Promise<Role[]> {
    const rows = await getClient({ db: this.db, tx })
      .select()
      .from(role)
      .where(activeInMinistry({ churchId, ministryId }))
      .orderBy(asc(sql`lower(${role.name})`), asc(role.id));
    return rows.map(mapRole);
  }

  async countActiveByMinistry({
    churchId,
    ministryIds,
  }: CountActiveRolesByMinistryInput): Promise<Map<MinistryId, number>> {
    if (ministryIds.length === 0) return new Map();
    // list-order: grouped counts read into a Map by ministry
    const rows = await this.db
      .select({ ministryId: role.ministryId, total: count() })
      .from(role)
      .where(
        and(
          withChurchIsolation({ table: role, churchId }),
          inArray(role.ministryId, ministryIds),
          isNull(role.archivedAt),
        ),
      )
      .groupBy(role.ministryId);
    return new Map(
      rows.map((row) => [row.ministryId as MinistryId, row.total]),
    );
  }

  async create({
    churchId,
    ministryId,
    name,
    tx,
  }: CreateRoleRecordInput): Promise<Role> {
    const insert = getClient({ db: this.db, tx })
      .insert(role)
      .values({ churchId, ministryId, name })
      .returning();
    const [row] = await refuseNameInUse({ write: insert });
    if (!row) throw new Error('Role insert failed');
    return mapRole(row);
  }

  async rename({
    churchId,
    ministryId,
    roleId,
    name,
    tx,
  }: RenameRoleRecordInput): Promise<Role> {
    if (!isValidUuid(roleId)) {
      throw new NotFoundError(`Role not found: ${roleId}`);
    }
    const update = getClient({ db: this.db, tx })
      .update(role)
      .set({ name })
      .where(
        and(eq(role.id, roleId), activeInMinistry({ churchId, ministryId })),
      )
      .returning();
    const [row] = await refuseNameInUse({ write: update });
    if (!row) throw new NotFoundError(`Role not found: ${roleId}`);
    return mapRole(row);
  }

  async lockActiveForUse({
    churchId,
    ministryId,
    roleIds,
    tx,
  }: LockActiveRolesForUseInput): Promise<Role[]> {
    const ids = [...new Set(roleIds)].filter(isValidUuid);
    if (ids.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .select()
      .from(role)
      .where(
        and(inArray(role.id, ids), activeInMinistry({ churchId, ministryId })),
      )
      .orderBy(asc(role.id))
      .for('share');
    return rows.map(mapRole);
  }

  async lockActiveForArchive({
    churchId,
    ministryId,
    roleId,
    tx,
  }: LockActiveRoleForArchiveInput): Promise<Role> {
    if (!isValidUuid(roleId)) {
      throw new NotFoundError(`Role not found: ${roleId}`);
    }
    // list-order: locks one role by primary key
    const [row] = await getClient({ db: this.db, tx })
      .select()
      .from(role)
      .where(
        and(eq(role.id, roleId), activeInMinistry({ churchId, ministryId })),
      )
      .for('update');
    if (!row) throw new NotFoundError(`Role not found: ${roleId}`);
    return mapRole(row);
  }

  async archive({
    churchId,
    roleId,
    archivedAt,
    tx,
  }: ArchiveRoleRecordInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(role)
      .set({ archivedAt: toDate({ instant: archivedAt }) })
      .where(
        and(
          eq(role.id, roleId),
          withChurchIsolation({ table: role, churchId }),
        ),
      );
  }
}
