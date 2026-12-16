import { NotFoundError } from '@lunalabs/building-blocks';
import { now } from '@lunalabs/time';
import type { ArchiveBlocker } from '../domain/archive-blockers';
import type {
  ArchiveMinistryRoleInput,
  CreateMinistryRoleInput,
  DbMinistryRoleManagerDependencies,
  EnsureActiveMinistryInput,
  IMinistryRoleManager,
  ListMinistryRolesInput,
  RenameMinistryRoleInput,
} from '../domain/contracts/application/ministry-role-manager';
import type { ArchiveBlockerAnswer } from '../domain/contracts/infrastructure/archive-blocker-answer';
import type { MinistryRepository } from '../domain/contracts/infrastructure/ministry.repository';
import type { RoleRepository } from '../domain/contracts/infrastructure/role.repository';
import type { Role } from '../domain/entities/role';
import { RoleInUseError } from '../domain/errors/role-in-use';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export class DbMinistryRoleManager implements IMinistryRoleManager {
  private readonly ministryRepository: MinistryRepository;
  private readonly roleRepository: RoleRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly archiveBlockerAnswers: ArchiveBlockerAnswer[];

  constructor({
    ministryRepository,
    roleRepository,
    unitOfWork,
    archiveBlockerAnswers,
  }: DbMinistryRoleManagerDependencies) {
    this.ministryRepository = ministryRepository;
    this.roleRepository = roleRepository;
    this.unitOfWork = unitOfWork;
    this.archiveBlockerAnswers = archiveBlockerAnswers;
  }

  async list(input: ListMinistryRolesInput): Promise<Role[]> {
    await this.ensureActiveMinistry(input);
    return this.roleRepository.listActiveByMinistry(input);
  }

  async create(input: CreateMinistryRoleInput): Promise<Role> {
    await this.ensureActiveMinistry(input);
    return this.roleRepository.create(input);
  }

  async rename(input: RenameMinistryRoleInput): Promise<Role> {
    await this.ensureActiveMinistry(input);
    return this.roleRepository.rename(input);
  }

  async archive({
    churchId,
    ministryId,
    roleId,
  }: ArchiveMinistryRoleInput): Promise<void> {
    await this.unitOfWork.run(async (tx) => {
      await this.ensureActiveMinistry({ churchId, ministryId, tx });
      // The update lock makes fresh-use writes (which share-lock the Role)
      // either commit before the blocker read or see the archive and refuse.
      await this.roleRepository.lockActiveForArchive({
        churchId,
        ministryId,
        roleId,
        tx,
      });
      const at = now();
      const blockers: ArchiveBlocker[] = [];
      // Sequential: every answer reads through the archive's one transaction.
      for (const answer of this.archiveBlockerAnswers) {
        const answered = await answer.listRoleArchiveBlockers({
          churchId,
          roleId,
          now: at,
          tx,
        });
        blockers.push(...answered);
      }
      if (blockers.length > 0) throw new RoleInUseError({ blockers });
      await this.roleRepository.archive({
        churchId,
        roleId,
        archivedAt: at,
        tx,
      });
    });
  }

  private async ensureActiveMinistry({
    churchId,
    ministryId,
    tx,
  }: EnsureActiveMinistryInput): Promise<void> {
    const ministry = await this.ministryRepository.getById({
      churchId,
      id: ministryId,
      tx,
    });
    if (ministry.deletedAt) {
      throw new NotFoundError(`Ministry not found: ${ministryId}`);
    }
  }
}
