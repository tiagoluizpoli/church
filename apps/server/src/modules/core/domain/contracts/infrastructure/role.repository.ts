import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { RoleId } from '../../branded-ids/role-id';
import type { Role } from '../../entities/role';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ListRolesByIdsInput {
  churchId: ChurchId;
  roleIds: RoleId[];
  tx?: TransactionContext;
}

/**
 * `getById`, `listByIds` and `listByMinistry` are historical reads: they resolve
 * archived Roles too. Fresh use goes through `listActiveByMinistry` or
 * `lockActiveForUse`.
 */
export interface RoleRepository {
  /** The Church's Roles among the ids, in one read, by name; archived included. */
  listByIds(input: ListRolesByIdsInput): Promise<Role[]>;

  getById(input: GetRoleByIdInput): Promise<Role>;

  listByMinistry(input: ListRolesByMinistryInput): Promise<Role[]>;

  /** Active Roles, alphabetical ignoring case. */
  listActiveByMinistry(input: ListRolesByMinistryInput): Promise<Role[]>;

  /** Active Role count per Ministry in one query; Ministries with none are absent. */
  countActiveByMinistry(
    input: CountActiveRolesByMinistryInput,
  ): Promise<Map<MinistryId, number>>;

  /** `RoleNameInUseError` when an active Role of the Ministry has the name, ignoring case. */
  create(input: CreateRoleRecordInput): Promise<Role>;

  /** `NotFoundError` unless active in the Ministry; name refusal as `create`. */
  rename(input: RenameRoleRecordInput): Promise<Role>;

  /**
   * The requested Roles that are active in the Ministry, share-locked until
   * `tx` ends so a concurrent archive waits for this fresh use to commit.
   */
  lockActiveForUse(input: LockActiveRolesForUseInput): Promise<Role[]>;

  /** The active Role, update-locked against concurrent fresh use; else `NotFoundError`. */
  lockActiveForArchive(input: LockActiveRoleForArchiveInput): Promise<Role>;

  archive(input: ArchiveRoleRecordInput): Promise<void>;
}

export interface GetRoleByIdInput {
  churchId: ChurchId;
  id: RoleId;
  tx?: TransactionContext;
}

export interface ListRolesByMinistryInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  tx?: TransactionContext;
}

export interface CountActiveRolesByMinistryInput {
  churchId: ChurchId;
  ministryIds: MinistryId[];
}

export interface CreateRoleRecordInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  name: string;
  tx?: TransactionContext;
}

export interface RenameRoleRecordInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  roleId: RoleId;
  name: string;
  tx?: TransactionContext;
}

export interface LockActiveRolesForUseInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  roleIds: string[];
  tx: TransactionContext;
}

export interface LockActiveRoleForArchiveInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  roleId: RoleId;
  tx: TransactionContext;
}

export interface ArchiveRoleRecordInput {
  churchId: ChurchId;
  roleId: RoleId;
  archivedAt: Instant;
  tx: TransactionContext;
}
