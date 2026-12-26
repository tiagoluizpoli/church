import { DomainError } from '@lunalabs/building-blocks';
import type { Instant } from '@lunalabs/time';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';

/** A block with a served Shift that names no ShiftRequirement. */
export interface FlaggedBlock {
  eventTimeBlockId: EventTimeBlockId;
  startsAt: Instant;
}

export interface AskBlockedFlaggedShiftsErrorInput {
  flaggedBlocks: FlaggedBlock[];
}

export class AskBlockedFlaggedShiftsError extends DomainError {
  readonly code = 'ASK_BLOCKED_FLAGGED_SHIFTS' as const;
  readonly flaggedBlocks: FlaggedBlock[];

  constructor({ flaggedBlocks }: AskBlockedFlaggedShiftsErrorInput) {
    super('Availability cannot be asked while a served Shift is flagged');
    this.flaggedBlocks = flaggedBlocks;
  }
}
