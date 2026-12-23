import { DomainError } from '@lunalabs/building-blocks';

/**
 * A write of a Church's Modules came without the clearance of its own
 * "before this Church's Modules change" question: a bug, never a refusal.
 */
export class ModulesChangeNotClearedError extends DomainError {
  readonly code = 'MODULES_CHANGE_NOT_CLEARED' as const;

  constructor() {
    super('A Church’s Modules were written without asking Billing first.');
  }
}
