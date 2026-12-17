import type { CorePermissionRecords } from '../../permissions/core-access';
import type { IAuthorityManager } from './authority-manager';

export interface AuthorityGuardDependencies<TRecords = CorePermissionRecords> {
  manager: IAuthorityManager<TRecords>;
}

/** The authority checks a controller asks for; a subset of `IAuthorityManager`. */
export type IAuthorityGuard<TRecords = CorePermissionRecords> = Pick<
  IAuthorityManager<TRecords>,
  | 'decidePermission'
  | 'decidePermissionAnywhere'
  | 'decideMinistryPermission'
  | 'resolveReach'
  | 'decideAuthority'
  | 'decideManageAnyMinistry'
  | 'decideManageMinistry'
  | 'canManageChurch'
  | 'resolveCallerCapabilities'
>;
