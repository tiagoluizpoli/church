import { DomainError } from '@lunalabs/building-blocks';

export class LastRemainingEventTimeBlockError extends DomainError {
  readonly code = 'LAST_REMAINING_EVENT_TIME_BLOCK' as const;

  constructor() {
    super(
      'Cannot delete the only remaining event time block for a day; delete the day instead',
    );
  }
}
