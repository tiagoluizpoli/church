import { now } from '@lunalabs/time';
import type { ArchiveBlocker } from '../domain/archive-blockers';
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
import type { MinistryRepository } from '../domain/contracts/infrastructure/ministry.repository';
import type { SectorRepository } from '../domain/contracts/infrastructure/sector.repository';
import type { Sector } from '../domain/entities/sector';
import { SectorInUseError } from '../domain/errors/sector-in-use';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export class DbSectorManager implements ISectorManager {
  private readonly ministryRepository: MinistryRepository;
  private readonly sectorRepository: SectorRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly archiveBlockerAnswers: ArchiveBlockerAnswer[];

  constructor({
    ministryRepository,
    sectorRepository,
    unitOfWork,
    archiveBlockerAnswers,
  }: DbSectorManagerDependencies) {
    this.ministryRepository = ministryRepository;
    this.sectorRepository = sectorRepository;
    this.unitOfWork = unitOfWork;
    this.archiveBlockerAnswers = archiveBlockerAnswers;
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

  async archive(input: ArchiveSectorInput): Promise<void> {
    await this.unitOfWork.run(async (tx) => {
      await this.lockActiveMinistry({ ...input, tx });
      // The lock is taken first so the guard reads every committed new use.
      await this.sectorRepository.lockActiveForArchive({ ...input, tx });
      const at = now();
      const blockers: ArchiveBlocker[] = [];
      // Sequential: every answer reads through the archive's one transaction.
      for (const answer of this.archiveBlockerAnswers) {
        const answered = await answer.listSectorArchiveBlockers({
          churchId: input.churchId,
          sectorId: input.sectorId,
          now: at,
          tx,
        });
        blockers.push(...answered);
      }
      if (blockers.length > 0) throw new SectorInUseError({ blockers });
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
