import { DomainError } from '@lunalabs/building-blocks';
import type { ArchiveBlocker, RemovableArchiveUse } from '../archive-blockers';

export interface RoleInUseErrorInput {
  blockers: ArchiveBlocker[];
  /** Only when nothing blocks: the uses a confirmed archive removes. */
  removable?: RemovableArchiveUse[];
}

/** Upcoming ShiftRequirements or a UsualSetup headcount still use the Role. */
export class RoleInUseError extends DomainError {
  readonly code = 'ROLE_IN_USE' as const;
  readonly blockers: ArchiveBlocker[];
  readonly removable: RemovableArchiveUse[];

  constructor({ blockers, removable = [] }: RoleInUseErrorInput) {
    super('The Role is still used by upcoming planning or a UsualSetup');
    this.blockers = blockers;
    this.removable = removable;
  }
}
