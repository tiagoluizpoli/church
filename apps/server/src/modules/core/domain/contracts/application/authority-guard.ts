import type { CorePermissionQuestion } from '../../permissions/core-access';
import type { AskedQuestion } from '../../permissions/permission-question';
import type { IAuthorityManager } from './authority-manager';

export interface AuthorityGuardDependencies<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> {
  manager: IAuthorityManager<TQuestion>;
}

/** The authority checks a controller asks for; a subset of `IAuthorityManager`. */
export type IAuthorityGuard<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> = Pick<
  IAuthorityManager<TQuestion>,
  | 'decidePermission'
  | 'decidePermissionAnywhere'
  | 'decideMinistryPermission'
  | 'resolveAccess'
  | 'resolveReach'
  | 'resolveCallerCapabilities'
>;
