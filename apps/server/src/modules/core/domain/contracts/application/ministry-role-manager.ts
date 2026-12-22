import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { RoleId } from '../../branded-ids/role-id';
import type { Role } from '../../entities/role';
import type { ArchiveBlockerAnswer } from '@/modules/core/domain/contracts/infrastructure/archive-blocker-answer';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { RoleRepository } from '@/modules/core/domain/contracts/infrastructure/role.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface ListMinistryRolesInput {
  churchId: ChurchId;
  ministryId: MinistryId;
}

export interface CreateMinistryRoleInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  name: string;
}

export interface RenameMinistryRoleInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  roleId: RoleId;
  name: string;
}

export interface ArchiveMinistryRoleInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  roleId: RoleId;
  /** Removes the uses an off Module answers as removable; without it they refuse. */
  confirmRemoval?: boolean;
}

/**
 * The Role registry of an active Ministry. Every operation answers
 * `NotFoundError` for an archived, missing or other-Church Ministry, and
 * for a Role that is archived or belongs to another Ministry.
 */
export interface IMinistryRoleManager {
  /** Active Roles, alphabetical ignoring case. */
  list(input: ListMinistryRolesInput): Promise<Role[]>;
  /** `RoleNameInUseError` when an active Role of the Ministry has the name, ignoring case. */
  create(input: CreateMinistryRoleInput): Promise<Role>;
  /** Same identity, new name, shown by every historical read. */
  rename(input: RenameMinistryRoleInput): Promise<Role>;
  /**
   * `RoleInUseError` with typed locations while an upcoming ShiftRequirement
   * or a UsualSetup headcount uses the Role. While Scheduling is off, a
   * UsualSetup headcount is removable instead: refused with the removable
   * Ministries unless `confirmRemoval`, then removed with the archive.
   * Qualifications, past requirements and Assignments are kept and never block.
   */
  archive(input: ArchiveMinistryRoleInput): Promise<void>;
}

export interface DbMinistryRoleManagerDependencies {
  ministryRepository: MinistryRepository;
  roleRepository: RoleRepository;
  unitOfWork: UnitOfWork;
  /** The Modules answering the archive blockers extension point, in order. */
  archiveBlockerAnswers: ArchiveBlockerAnswer[];
  /** Tells each answer whether its Module is on. */
  churchModuleRepository: ChurchModuleRepository;
  /** The Church lock a Module switch takes, held before the Module state is read. */
  churchAccessRepository: ChurchAccessRepository;
}

export interface EnsureActiveMinistryInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  tx?: TransactionContext;
}
