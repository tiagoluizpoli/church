import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { SectorId } from '../../branded-ids/sector-id';
import type { Sector } from '../../entities/sector';
import type { ArchiveBlockerAnswer } from '@/modules/core/domain/contracts/infrastructure/archive-blocker-answer';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { SectorRepository } from '@/modules/core/domain/contracts/infrastructure/sector.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface ListActiveSectorsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
}

export interface CreateSectorInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  name: string;
}

export interface RenameSectorInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  sectorId: SectorId;
  name: string;
}

export interface ArchiveSectorInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  sectorId: SectorId;
  /** Removes the uses an off Module answers as removable; without it they refuse. */
  confirmRemoval?: boolean;
}

/**
 * A Ministry's Sector registry. Callers have already admitted the manager; an
 * archived Ministry, or a Sector outside it, is not found.
 */
export interface ISectorManager {
  /** Active Sectors, alphabetical ignoring case. */
  list(input: ListActiveSectorsInput): Promise<Sector[]>;
  /** `SectorNameInUseError` when an active Sector of the Ministry has the name, ignoring case. */
  create(input: CreateSectorInput): Promise<Sector>;
  /** Renames the identity, so history shows the new name too. */
  rename(input: RenameSectorInput): Promise<Sector>;
  /**
   * `SectorInUseError` while upcoming requirements or a UsualSetup use it.
   * While Scheduling is off a UsualSetup headcount is removable instead, as
   * for a Role's archive.
   */
  archive(input: ArchiveSectorInput): Promise<void>;
}

export interface DbSectorManagerDependencies {
  ministryRepository: MinistryRepository;
  sectorRepository: SectorRepository;
  unitOfWork: UnitOfWork;
  /** The Modules answering the archive blockers extension point, in order. */
  archiveBlockerAnswers: ArchiveBlockerAnswer[];
  /** Tells each answer whether its Module is on. */
  churchModuleRepository: ChurchModuleRepository;
  /** The Church lock a Module switch takes, held before the Module state is read. */
  churchAccessRepository: ChurchAccessRepository;
}

export interface LockActiveMinistryInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  tx: TransactionContext;
}
