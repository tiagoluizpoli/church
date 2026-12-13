import { DomainError } from '@lunalabs/building-blocks';
import type { Instant } from '@lunalabs/time';

export interface RemindOnCooldownErrorInput {
  remindAvailableAt: Instant;
}

export class RemindOnCooldownError extends DomainError {
  readonly code = 'REMIND_ON_COOLDOWN' as const;
  readonly remindAvailableAt: Instant;

  constructor({ remindAvailableAt }: RemindOnCooldownErrorInput) {
    super('This Schedule was reminded too recently');
    this.remindAvailableAt = remindAvailableAt;
  }
}
