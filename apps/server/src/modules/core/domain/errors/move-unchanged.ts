import { DomainError } from '@lunalabs/building-blocks';

/** The move's target is the scope's current start: nothing would move. */
export class MoveUnchangedError extends DomainError {
  readonly code = 'MOVE_UNCHANGED' as const;

  constructor() {
    super('The move keeps the current start, so nothing changes');
  }
}
