import { DomainError } from '@lunalabs/building-blocks';

export class InvalidDateRangeError extends DomainError {
  readonly code = 'INVALID_DATE_RANGE' as const;

  constructor() {
    super('Start date must be before end date');
  }
}
