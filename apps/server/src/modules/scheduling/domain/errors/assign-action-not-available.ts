import { DomainError } from '@lunalabs/building-blocks';

export class AssignActionNotAvailableError extends DomainError {
  readonly code = 'ASSIGN_ACTION_NOT_AVAILABLE';

  constructor() {
    super('Schedule action is not available');
  }
}
