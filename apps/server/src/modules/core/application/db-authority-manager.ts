import { NotFoundError } from '@lunalabs/building-blocks';
import { AuthorityService } from '../domain/authority/authority-service';
import type {
  AuthorityActor,
  AuthorityDecision,
  MinistryReach,
} from '../domain/authority/types';
import type { ChurchId } from '../domain/branded-ids/church-id';
import type { MinistryId } from '../domain/branded-ids/ministry-id';
import type {
  AuthorityCaller,
  CallerCapabilitiesProjection,
  CanManageInvitationsInput,
  CanManageMinistryMembershipsInput,
  DbAuthorityManagerDependencies,
  DecideForActorInput,
  DecideManageMinistryMembershipInput,
  DecideMinistryPermissionRequest,
  DecidePermissionAnywhereRequest,
  DecidePermissionRequest,
  IAuthorityManager,
  LedMinistryCapability,
  ListSchedulingChurchIdsInput,
  MinistryExistsInput,
  MinistryMembershipAuthorityTarget,
  MinistryMembershipHints,
  MinistryMembershipQuestionInput,
  ResolveActorInput,
  ResolveCallerCapabilitiesInput,
  ResolveReachRequest,
} from '../domain/contracts/application/authority-manager';
import type { AuthorityActorRepository } from '../domain/contracts/infrastructure/authority-actor.repository';
import type { MinistryRepository } from '../domain/contracts/infrastructure/ministry.repository';
import type { SchedulingScopeRepository } from '../domain/contracts/infrastructure/scheduling-scope.repository';
import type { CorePermissionQuestion } from '../domain/permissions/core-access';
import { corePermissionCatalog } from '../domain/permissions/core-permission-catalog';
import type {
  AskedAccess,
  AskedCatalog,
  AskedQuestion,
  MinistryPermission,
  ReachPermission,
} from '../domain/permissions/permission-question';
import { recordQuestion } from '../domain/permissions/record-question';

/** The Access Roles that manage a whole Church. */
const ADMIN_ROLES: ReadonlySet<string> = new Set(['owner', 'admin']);

/** Making or unmaking a leader gives or takes an Access Role; the rest changes the membership. */
function membershipQuestion({
  churchId,
  target: { operation, ...target },
}: MinistryMembershipQuestionInput): CorePermissionQuestion {
  if (operation === 'changeLevel') {
    const { ministryId } = target;
    return {
      permission: 'core:access-roles.change',
      record: { churchId, ministryId, accessRole: 'ministry-leader' },
    };
  }
  return {
    permission: 'core:ministry-members.change',
    record: { churchId, ...target, operation },
  };
}

export class DbAuthorityManager<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> implements IAuthorityManager<TQuestion>
{
  private readonly actorRepository: AuthorityActorRepository;
  private readonly scopeRepository: SchedulingScopeRepository;
  private readonly ministryRepository: MinistryRepository;
  private readonly catalog: AskedCatalog<TQuestion | CorePermissionQuestion>;

  constructor({
    actorRepository,
    scopeRepository,
    ministryRepository,
    permissionCatalog = corePermissionCatalog,
  }: DbAuthorityManagerDependencies<TQuestion>) {
    this.actorRepository = actorRepository;
    this.scopeRepository = scopeRepository;
    this.ministryRepository = ministryRepository;
    this.catalog = permissionCatalog;
  }

  async decidePermission(
    input: DecidePermissionRequest<TQuestion>,
  ): Promise<AuthorityDecision> {
    const { question, scope } = input;
    const actor = await this.resolveActor(input);
    return this.decide({ actor, question, scope });
  }

  async decidePermissionAnywhere(
    input: DecidePermissionAnywhereRequest<TQuestion['permission']>,
  ): Promise<AuthorityDecision> {
    const { permission } = input;
    const { catalog } = this;
    const actor = await this.resolveActor(input);
    return AuthorityService.decideAnywhere<TQuestion>({
      catalog,
      actor,
      permission,
    });
  }

  async decideMinistryPermission(
    input: DecideMinistryPermissionRequest<MinistryPermission<TQuestion>>,
  ): Promise<AuthorityDecision> {
    const { churchId, ministryId, permission } = input;
    if (!(await this.ministryExists(input))) {
      return { allowed: false, reason: 'RESOURCE_NOT_FOUND' };
    }
    const actor = await this.resolveActor(input);
    const question = recordQuestion<TQuestion>({
      permission,
      record: { churchId, ministryId },
    });
    return this.decide({ actor, question, scope: 'object' });
  }

  async resolveAccess(input: AuthorityCaller): Promise<AskedAccess<TQuestion>> {
    const { catalog } = this;
    const actor = await this.resolveActor(input);
    return AuthorityService.accessOf({ catalog, actor });
  }

  async resolveReach(
    input: ResolveReachRequest<ReachPermission<TQuestion>>,
  ): Promise<MinistryReach | null> {
    const { permission } = input;
    const { catalog } = this;
    const actor = await this.resolveActor(input);
    return AuthorityService.resolveReach({ catalog, actor, permission });
  }

  async canManageInvitations(
    input: CanManageInvitationsInput,
  ): Promise<boolean[]> {
    const { churchId, invitations } = input;
    const actor = await this.resolveActor(input);
    return invitations.map(
      (invitation) =>
        this.decideCore({
          actor,
          question: {
            permission: 'core:invitations.change',
            record: { churchId, ...invitation },
          },
        }).allowed,
    );
  }

  async decideManageMinistryMembership(
    input: DecideManageMinistryMembershipInput,
  ): Promise<AuthorityDecision> {
    const actor = await this.resolveActor(input);
    const question = membershipQuestion(input);
    return this.decideCore({ actor, question, scope: 'withinMinistry' });
  }

  async canManageMinistryMemberships(
    input: CanManageMinistryMembershipsInput,
  ): Promise<MinistryMembershipHints[]> {
    const { churchId, targets } = input;
    const actor = await this.resolveActor(input);
    const allows = (target: MinistryMembershipAuthorityTarget) => {
      const question = membershipQuestion({ churchId, target });
      return this.decideCore({ actor, question }).allowed;
    };
    return targets.map((target) => ({
      editRoles: allows({ ...target, operation: 'editRoles' }),
      changeLevel: allows({ ...target, operation: 'changeLevel' }),
      endMembership: allows({ ...target, operation: 'endMembership' }),
    }));
  }

  async resolveCallerCapabilities(
    input: ResolveCallerCapabilitiesInput,
  ): Promise<CallerCapabilitiesProjection> {
    const { churchId } = input;
    const actor = await this.resolveActor(input);
    const heldRoles = AuthorityService.heldRoles({ actor });
    const leaderOf = heldRoles.flatMap((held) =>
      held.role === 'ministry-leader' && 'ministryId' in held.facts
        ? [held.facts.ministryId]
        : [],
    );
    const ledMinistryIds = new Set(leaderOf);
    // Keyed by Ministry, in membership order, so one Ministry is listed once.
    const ledEntries = actor.ministryMemberships
      .filter(({ ministryId }) => ledMinistryIds.has(ministryId))
      .map<[MinistryId, LedMinistryCapability]>(
        ({ ministryId, ministryName }) => [
          ministryId,
          { ministryId, name: ministryName },
        ],
      );
    const ledMinistries = new Map(ledEntries);
    return {
      churchId,
      isChurchAdmin: heldRoles.some(({ role }) => ADMIN_ROLES.has(role)),
      ledMinistries: [...ledMinistries.values()],
      hasVolunteerMembership: heldRoles.some(
        ({ role }) => role === 'volunteer',
      ),
    };
  }

  async listSchedulingChurchIds(
    input: ListSchedulingChurchIdsInput,
  ): Promise<ChurchId[]> {
    const scopes = await this.scopeRepository.listSchedulingScopes(input);
    return scopes
      .filter(
        ({ churchAccessLevel, leadsMinistry }) =>
          AuthorityService.isChurchAdmin({ accessLevel: churchAccessLevel }) ||
          leadsMinistry,
      )
      .map(({ churchId }) => churchId);
  }

  private decide(input: DecideForActorInput<TQuestion>): AuthorityDecision {
    return AuthorityService.decide({ catalog: this.catalog, ...input });
  }

  /** A question of Core's own, which every catalog answers. */
  private decideCore(
    input: DecideForActorInput<CorePermissionQuestion>,
  ): AuthorityDecision {
    return AuthorityService.decide<CorePermissionQuestion>({
      catalog: this.catalog,
      ...input,
    });
  }

  private async ministryExists({
    churchId,
    ministryId,
  }: MinistryExistsInput): Promise<boolean> {
    try {
      await this.ministryRepository.getById({ churchId, id: ministryId });
      return true;
    } catch (error) {
      if (error instanceof NotFoundError) return false;
      throw error;
    }
  }

  /**
   * The request's own caller when it is this User in this Church; otherwise, and
   * always inside a `tx` (a check under the caller's locks), a fresh read.
   */
  private async resolveActor({
    churchId,
    userId,
    actor,
    tx,
  }: ResolveActorInput): Promise<AuthorityActor> {
    if (!tx && actor?.userId === userId && actor.activeChurchId === churchId) {
      return actor;
    }
    return this.actorRepository.resolveActor({
      userId,
      activeChurchId: churchId,
      tx,
    });
  }
}
