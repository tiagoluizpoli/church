import { DomainError } from '@lunalabs/building-blocks';

/** A new Cycle's last day is before today: it could never be edited or deleted. */
export class CycleAlreadyEndedError extends DomainError {
  readonly code = 'CYCLE_ALREADY_ENDED' as const;

  constructor() {
    super('A Cycle must end today or later');
  }
}
