import { DomainError } from '@lunalabs/building-blocks';

/** A change of a Module that is locked (read-only) in the Active Church (spec #1552). */
export class ModuleLockedError extends DomainError {
  readonly code = 'MODULE_LOCKED' as const;

  constructor() {
    super('This Module is read-only in the Active Church');
  }
}
