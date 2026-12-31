import { DomainError } from '@lunalabs/building-blocks/domain-error';
import type { PermissionNotHeldErrorOptions } from './permission-not-held-error.types';

/** The person holds this permission over no record at all. */
export class PermissionNotHeldError extends DomainError {
  readonly code = 'PERMISSION_NOT_HELD' as const;
  readonly permission: string;

  constructor({ permission }: PermissionNotHeldErrorOptions) {
    super(`${permission} is not held anywhere`);
    this.permission = permission;
  }
}
