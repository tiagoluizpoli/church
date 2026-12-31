import { DomainError } from '@lunalabs/building-blocks';
import type { ModulesChangeRefusalReason } from '../services/modules/modules-change-clearance.types';

export interface ModulesChangeRefusedErrorInput {
  reason: ModulesChangeRefusalReason;
}

/**
 * Billing wasn't ready for a change of the Church's Modules that a job makes:
 * nothing changed, and the job fails for that Church.
 */
export class ModulesChangeRefusedError extends DomainError {
  readonly code: ModulesChangeRefusalReason;

  constructor({ reason }: ModulesChangeRefusedErrorInput) {
    super(`The Church's Modules can't change now: ${reason}.`);
    this.code = reason;
  }
}
