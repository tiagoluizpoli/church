import type { AnyCondition } from './permission-catalog.types';

/** One permission, held where its condition matches. */
export interface GrantedPermission {
  permission: string;
  condition: AnyCondition;
}

export interface CaslPermissionAccessOptions {
  granted: readonly GrantedPermission[];
}
