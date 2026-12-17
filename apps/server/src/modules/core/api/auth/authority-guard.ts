import type {
  AuthorityDecision,
  MinistryReach,
} from '../../domain/authority/types';
import type {
  AuthorityGuardDependencies,
  IAuthorityGuard,
} from '../../domain/contracts/application/authority-guard';
import type {
  AuthorityCaller,
  CallerCapabilitiesProjection,
  DecideMinistryPermissionRequest,
  DecidePermissionAnywhereRequest,
  DecidePermissionRequest,
  IAuthorityManager,
  ResolveCallerCapabilitiesInput,
  ResolveReachRequest,
} from '../../domain/contracts/application/authority-manager';
import type { CorePermissionQuestion } from '../../domain/permissions/core-access';
import type {
  AskedAccess,
  AskedQuestion,
  MinistryPermission,
  ReachPermission,
} from '../../domain/permissions/permission-question';

/**
 * The controller-facing subset of `IAuthorityManager`, passed straight
 * through. Controllers ask it through the shared guards in `permission-access`,
 * which fix the 403-before-404 order and send the refusal.
 */
export class AuthorityGuard<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> implements IAuthorityGuard<TQuestion>
{
  private readonly manager: IAuthorityManager<TQuestion>;

  constructor({ manager }: AuthorityGuardDependencies<TQuestion>) {
    this.manager = manager;
  }

  decidePermission(
    input: DecidePermissionRequest<TQuestion>,
  ): Promise<AuthorityDecision> {
    return this.manager.decidePermission(input);
  }

  decidePermissionAnywhere(
    input: DecidePermissionAnywhereRequest<TQuestion['permission']>,
  ): Promise<AuthorityDecision> {
    return this.manager.decidePermissionAnywhere(input);
  }

  decideMinistryPermission(
    input: DecideMinistryPermissionRequest<MinistryPermission<TQuestion>>,
  ): Promise<AuthorityDecision> {
    return this.manager.decideMinistryPermission(input);
  }

  resolveAccess(input: AuthorityCaller): Promise<AskedAccess<TQuestion>> {
    return this.manager.resolveAccess(input);
  }

  resolveReach(
    input: ResolveReachRequest<ReachPermission<TQuestion>>,
  ): Promise<MinistryReach | null> {
    return this.manager.resolveReach(input);
  }

  resolveCallerCapabilities(
    input: ResolveCallerCapabilitiesInput,
  ): Promise<CallerCapabilitiesProjection> {
    return this.manager.resolveCallerCapabilities(input);
  }
}
