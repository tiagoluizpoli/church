import { DomainError } from '@lunalabs/building-blocks';

/** A block turned on, or a setting saved, for a Ministry that has stopped serving Volunteer Scheduling. */
export class MinistryNotServingError extends DomainError {
  readonly code = 'MINISTRY_NOT_SERVING' as const;
  constructor() {
    super('The Ministry does not serve Volunteer Scheduling');
  }
}
