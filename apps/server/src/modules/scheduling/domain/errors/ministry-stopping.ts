import { DomainError } from '@lunalabs/building-blocks';

/**
 * A block turned on in an Event that a Ministry no longer serving Volunteer
 * Scheduling has no work under way in: Stopping, it enters no new Event, and
 * stopped, none at all.
 */
export class MinistryStoppingError extends DomainError {
  readonly code = 'MINISTRY_STOPPING' as const;
  constructor() {
    super('The Ministry is stopping Volunteer Scheduling');
  }
}
