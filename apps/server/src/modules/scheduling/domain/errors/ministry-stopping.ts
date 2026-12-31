import { DomainError } from '@lunalabs/building-blocks';

/** A block turned on by a Stopping Ministry in an Event it doesn't already serve. */
export class MinistryStoppingError extends DomainError {
  readonly code = 'MINISTRY_STOPPING' as const;
  constructor() {
    super('The Ministry is stopping Volunteer Scheduling');
  }
}
