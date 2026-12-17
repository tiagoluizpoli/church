import type {
  AuthorityDecision,
  MinistryReach,
} from '../../domain/authority/types';
import type {
  AuthorityGuardDependencies,
  IAuthorityGuard,
} from '../../domain/contracts/application/authority-guard';
import type {
  CallerCapabilitiesProjection,
  CanManageChurchInput,
  CanManageMinistryInput,
  DecideAuthorityInput,
  DecideMinistryPermissionRequest,
  DecidePermissionAnywhereRequest,
  DecidePermissionRequest,
  IAuthorityManager,
  ResolveCallerCapabilitiesInput,
  ResolveReachRequest,
} from '../../domain/contracts/application/authority-manager';

/**
 * The controller-facing subset of `IAuthorityManager`, passed straight
 * through. Controllers ask it through the shared guards in `permission-access`
 * (Core) and `authority-access` (Scheduling, until #1712)
 * (which fix the 403-before-404 order and send the refusal), or directly
 * for an object decision those guards then answer.
 */
export class AuthorityGuard implements IAuthorityGuard {
  private readonly manager: IAuthorityManager;

  constructor({ manager }: AuthorityGuardDependencies) {
    this.manager = manager;
  }

  decidePermission(input: DecidePermissionRequest): Promise<AuthorityDecision> {
    return this.manager.decidePermission(input);
  }

  decidePermissionAnywhere(
    input: DecidePermissionAnywhereRequest,
  ): Promise<AuthorityDecision> {
    return this.manager.decidePermissionAnywhere(input);
  }

  decideMinistryPermission(
    input: DecideMinistryPermissionRequest,
  ): Promise<AuthorityDecision> {
    return this.manager.decideMinistryPermission(input);
  }

  resolveReach(input: ResolveReachRequest): Promise<MinistryReach | null> {
    return this.manager.resolveReach(input);
  }

  decideAuthority(input: DecideAuthorityInput): Promise<AuthorityDecision> {
    return this.manager.decideAuthority(input);
  }

  decideManageAnyMinistry(
    input: CanManageChurchInput,
  ): Promise<AuthorityDecision> {
    return this.manager.decideManageAnyMinistry(input);
  }

  decideManageMinistry(
    input: CanManageMinistryInput,
  ): Promise<AuthorityDecision> {
    return this.manager.decideManageMinistry(input);
  }

  canManageChurch(input: CanManageChurchInput): Promise<boolean> {
    return this.manager.canManageChurch(input);
  }

  resolveCallerCapabilities(
    input: ResolveCallerCapabilitiesInput,
  ): Promise<CallerCapabilitiesProjection> {
    return this.manager.resolveCallerCapabilities(input);
  }
}
