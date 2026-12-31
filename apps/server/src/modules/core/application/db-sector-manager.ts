import { now } from '@lunalabs/time';
import type {
  ArchiveBlocker,
  RemovableArchiveUse,
} from '../domain/archive-blockers';
import type {
  ArchiveSectorInput,
  CreateSectorInput,
  DbSectorManagerDependencies,
  ISectorManager,
  ListActiveSectorsInput,
  LockActiveMinistryInput,
  RenameSectorInput,
} from '../domain/contracts/application/sector-manager';
import type { ArchiveBlockerAnswer } from '../domain/contracts/infrastructure/archive-blocker-answer';
import type { ChurchAccessRepository } from '../domain/contracts/infrastructure/church-access.repository';
import type { ChurchModuleRepository } from '../domain/contracts/infrastructure/church-module.repository';
import type { MinistryRepository } from '../domain/contracts/infrastructure/ministry.repository';
import type { SectorRepository } from '../domain/contracts/infrastructure/sector.repository';
import type { Sector } from '../domain/entities/sector';
import { ItemUsedWhileLockedError } from '../domain/errors/item-used-while-locked';
import { SectorInUseError } from '../domain/errors/sector-in-use';
import { isModuleOn } from '../domain/module-state';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export class DbSectorManager implements ISectorManager {
  private readonly ministryRepository: MinistryRepository;
  private readonly sectorRepository: SectorRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly archiveBlockerAnswers: ArchiveBlockerAnswer[];
  private readonly churchModuleRepository: ChurchModuleRepository;
  private readonly churchAccessRepository: ChurchAccessRepository;

  constructor({
    ministryRepository,
    sectorRepository,
    unitOfWork,
    archiveBlockerAnswers,
    churchModuleRepository,
    churchAccessRepository,
  }: DbSectorManagerDependencies) {
    this.ministryRepository = ministryRepository;
    this.sectorRepository = sectorRepository;
    this.unitOfWork = unitOfWork;
    this.archiveBlockerAnswers = archiveBlockerAnswers;
    this.churchModuleRepository = churchModuleRepository;
    this.churchAccessRepository = churchAccessRepository;
  }

  async list(input: ListActiveSectorsInput): Promise<Sector[]> {
    return this.sectorRepository.listByMinistry(input);
  }

  async create(input: CreateSectorInput): Promise<Sector> {
    return this.unitOfWork.run(async (tx) => {
      await this.lockActiveMinistry({ ...input, tx });
      return this.sectorRepository.create({ ...input, tx });
    });
  }

  async rename(input: RenameSectorInput): Promise<Sector> {
    return this.unitOfWork.run(async (tx) => {
      await this.lockActiveMinistry({ ...input, tx });
      return this.sectorRepository.rename({ ...input, tx });
    });
  }

  async archive({
    confirmRemoval = false,
    ...input
  }: ArchiveSectorInput): Promise<void> {
    const { churchId, sectorId } = input;
    await this.unitOfWork.run(async (tx) => {
      // A turn-on waits for this archive, so no Cycle opens on the lines it removes.
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      await this.lockActiveMinistry({ ...input, tx });
      // The lock is taken first so the guard reads every committed new use.
      await this.sectorRepository.lockActiveForArchive({ ...input, tx });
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
        const uses = await answer.listSectorArchiveBlockers({
          churchId,
          sectorId,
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
      if (blockers.length > 0) throw new SectorInUseError({ blockers });
      if (removable.length > 0 && !confirmRemoval) {
        throw new SectorInUseError({ blockers, removable });
      }
      for (const answer of removing) {
        await answer.removeSectorUses({ churchId, sectorId, tx });
      }
      await this.sectorRepository.markArchived({ ...input, tx });
    });
  }

  // An archived Ministry is not found; the share lock serializes with its archive.
  private async lockActiveMinistry({
    churchId,
    ministryId,
    tx,
  }: LockActiveMinistryInput): Promise<void> {
    await this.ministryRepository.lockActive({
      churchId,
      ministryId,
      strength: 'share',
      tx,
    });
  }
}
