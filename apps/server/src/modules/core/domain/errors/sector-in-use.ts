import { DomainError } from '@lunalabs/building-blocks';
import type { ArchiveBlocker, RemovableArchiveUse } from '../archive-blockers';

export interface SectorInUseErrorInput {
  blockers: ArchiveBlocker[];
  /** Only when nothing blocks: the uses a confirmed archive removes. */
  removable?: RemovableArchiveUse[];
}

/** Upcoming ShiftRequirements or a UsualSetup headcount still use the Sector. */
export class SectorInUseError extends DomainError {
  readonly code = 'SECTOR_IN_USE' as const;
  readonly blockers: ArchiveBlocker[];
  readonly removable: RemovableArchiveUse[];

  constructor({ blockers, removable = [] }: SectorInUseErrorInput) {
    super('The Sector is still used by upcoming planning or a UsualSetup');
    this.blockers = blockers;
    this.removable = removable;
  }
}
