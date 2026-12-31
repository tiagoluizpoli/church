import { NotFoundError } from '@lunalabs/building-blocks';
import { now } from '@lunalabs/time';
import type {
  ArchiveBlocker,
  RemovableArchiveUse,
} from '../domain/archive-blockers';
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
import type { ChurchAccessRepository } from '../domain/contracts/infrastructure/church-access.repository';
import type { ChurchModuleRepository } from '../domain/contracts/infrastructure/church-module.repository';
import type { MinistryRepository } from '../domain/contracts/infrastructure/ministry.repository';
import type { RoleRepository } from '../domain/contracts/infrastructure/role.repository';
import type { Role } from '../domain/entities/role';
import { ItemUsedWhileLockedError } from '../domain/errors/item-used-while-locked';
import { RoleInUseError } from '../domain/errors/role-in-use';
import { isModuleOn } from '../domain/module-state';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export class DbMinistryRoleManager implements IMinistryRoleManager {
  private readonly ministryRepository: MinistryRepository;
  private readonly roleRepository: RoleRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly archiveBlockerAnswers: ArchiveBlockerAnswer[];
  private readonly churchModuleRepository: ChurchModuleRepository;
  private readonly churchAccessRepository: ChurchAccessRepository;

  constructor({
    ministryRepository,
    roleRepository,
    unitOfWork,
    archiveBlockerAnswers,
    churchModuleRepository,
    churchAccessRepository,
  }: DbMinistryRoleManagerDependencies) {
    this.ministryRepository = ministryRepository;
    this.roleRepository = roleRepository;
    this.unitOfWork = unitOfWork;
    this.archiveBlockerAnswers = archiveBlockerAnswers;
    this.churchModuleRepository = churchModuleRepository;
    this.churchAccessRepository = churchAccessRepository;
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
    confirmRemoval = false,
  }: ArchiveMinistryRoleInput): Promise<void> {
    await this.unitOfWork.run(async (tx) => {
      // A turn-on waits for this archive, so no Cycle opens on the lines it removes.
      await this.churchAccessRepository.lockChurch({ churchId, tx });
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
      const modulesOn = await this.churchModuleRepository.listOn({
        churchId,
        tx,
      });
      const blockers: ArchiveBlocker[] = [];
      const removable: RemovableArchiveUse[] = [];
      const removing: ArchiveBlockerAnswer[] = [];
      let lockedCode: string | undefined;
      // Sequential: every answer reads through the archive's one transaction.
      for (const answer of this.archiveBlockerAnswers) {
        const moduleOn = isModuleOn({ module: answer.module, modulesOn });
        const uses = await answer.listRoleArchiveBlockers({
          churchId,
          roleId,
          now: at,
          moduleOn,
          tx,
        });
        blockers.push(...uses.blockers);
        removable.push(...uses.removable);
        if (uses.removable.length > 0) removing.push(answer);
        lockedCode ??= uses.lockedCode;
      }
      // A locked Module's use refuses with its own code, whatever else blocks.
      if (lockedCode) {
        throw new ItemUsedWhileLockedError({ code: lockedCode, blockers });
      }
      // Removing the removable uses alone wouldn't let the archive through.
      if (blockers.length > 0) throw new RoleInUseError({ blockers });
      if (removable.length > 0 && !confirmRemoval) {
        throw new RoleInUseError({ blockers, removable });
      }
      for (const answer of removing) {
        await answer.removeRoleUses({ churchId, roleId, tx });
      }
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
