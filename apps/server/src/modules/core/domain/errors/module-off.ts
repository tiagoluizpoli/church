import { DomainError } from '@lunalabs/building-blocks';

/** The permission's Module is off in the Active Church (spec #1549). */
export class ModuleOffError extends DomainError {
  readonly code = 'MODULE_OFF' as const;

  constructor() {
    super('This Module is off in the Active Church');
  }
}
