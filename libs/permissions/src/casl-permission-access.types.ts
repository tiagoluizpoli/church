import type { HeldCondition } from './condition';
import type { AnyCondition } from './permission-catalog.types';
import type { RoleSource } from './permission-module';

/** One permission, held where its condition matches. */
export interface GrantedPermission {
  permission: string;
  condition: AnyCondition;
  /** A `fact` one is over the person's own records. */
  source: RoleSource;
}

/** The same, once its condition is known to be one the library can hold. */
export interface HeldPermission {
  permission: string;
  condition: HeldCondition;
  source: RoleSource;
}

export interface CaslPermissionAccessOptions {
  granted: readonly GrantedPermission[];
}
