import { DomainError } from '@lunalabs/building-blocks';

/** A new or changed time is not in the future: history is never rewritten. */
export class TimeInPastError extends DomainError {
  readonly code = 'TIME_IN_PAST' as const;

  constructor() {
    super('A new or changed time must be in the future');
  }
}
