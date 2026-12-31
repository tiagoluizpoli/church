import { DomainError } from '@lunalabs/building-blocks';

/**
 * ADR-0019: a Church Member who holds an active Volunteer profile in another
 * Church cannot be added; only they can start a Volunteer Transfer. The other
 * Church is never named.
 */
export class VolunteersInAnotherChurchError extends DomainError {
  readonly code = 'VOLUNTEERS_IN_ANOTHER_CHURCH' as const;

  constructor() {
    super('The Church Member volunteers in another Church');
  }
}
