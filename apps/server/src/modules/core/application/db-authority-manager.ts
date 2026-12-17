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
  CallerCapabilitiesProjection,
  CanManageChurchInput,
  CanManageInvitationsInput,
  CanManageMinistryInput,
  CanManageMinistryMembershipsInput,
  DbAuthorityManagerDependencies,
  DecideAuthorityInput,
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
import type {
  CorePermissionCatalog,
  CorePermissionQuestion,
} from '../domain/permissions/core-access';
import { corePermissionCatalog } from '../domain/permissions/core-permission-catalog';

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

export class DbAuthorityManager implements IAuthorityManager {
  private readonly actorRepository: AuthorityActorRepository;
  private readonly scopeRepository: SchedulingScopeRepository;
  private readonly ministryRepository: MinistryRepository;
  private readonly catalog: CorePermissionCatalog;

  constructor({
    actorRepository,
    scopeRepository,
    ministryRepository,
    permissionCatalog = corePermissionCatalog,
  }: DbAuthorityManagerDependencies) {
    this.actorRepository = actorRepository;
    this.scopeRepository = scopeRepository;
    this.ministryRepository = ministryRepository;
    this.catalog = permissionCatalog;
  }

  async decidePermission(
    input: DecidePermissionRequest,
  ): Promise<AuthorityDecision> {
    const { question, scope } = input;
    const actor = await this.resolveActor(input);
    return this.decide({ actor, question, scope });
  }

  async decidePermissionAnywhere(
    input: DecidePermissionAnywhereRequest,
  ): Promise<AuthorityDecision> {
    const { permission } = input;
    const { catalog } = this;
    const actor = await this.resolveActor(input);
    return AuthorityService.decideAnywhere({ catalog, actor, permission });
  }

  async decideMinistryPermission(
    input: DecideMinistryPermissionRequest,
  ): Promise<AuthorityDecision> {
    const { churchId, ministryId, permission } = input;
    if (!(await this.ministryExists(input))) {
      return { allowed: false, reason: 'RESOURCE_NOT_FOUND' };
    }
    const actor = await this.resolveActor(input);
    return this.decide({
      actor,
      question: { permission, record: { churchId, ministryId } },
      scope: 'object',
    });
  }

  async resolveReach(
    input: ResolveReachRequest,
  ): Promise<MinistryReach | null> {
    const { permission } = input;
    const { catalog } = this;
    const actor = await this.resolveActor(input);
    return AuthorityService.resolveReach({ catalog, actor, permission });
  }

  async decideAuthority(
    input: DecideAuthorityInput,
  ): Promise<AuthorityDecision> {
    const { resource, action, scope } = input;
    if (!resource) return { allowed: false, reason: 'RESOURCE_NOT_FOUND' };
    const actor = await this.resolveActor(input);
    return AuthorityService.authorize({ actor, action, resource, scope });
  }

  async decideManageAnyMinistry(
    input: CanManageChurchInput,
  ): Promise<AuthorityDecision> {
    const { churchId } = input;
    const actor = await this.resolveActor(input);
    const churchDecision = AuthorityService.authorize({
      actor,
      action: 'manage',
      resource: { type: 'church', churchId },
      scope: 'function',
    });
    if (churchDecision.allowed) return churchDecision;
    if (
      !actor.churchMembership ||
      actor.churchMembership.churchId !== churchId
    ) {
      return churchDecision;
    }

    for (const membership of actor.ministryMemberships) {
      if (membership.churchId !== churchId) continue;
      const ministryDecision = AuthorityService.authorize({
        actor,
        action: 'manage',
        resource: {
          type: 'ministry',
          churchId,
          ministryId: membership.ministryId,
        },
        scope: 'function',
      });
      if (ministryDecision.allowed) return ministryDecision;
    }
    return { allowed: false, reason: 'INSUFFICIENT_ACCESS_LEVEL' };
  }

  async canManageChurch(input: CanManageChurchInput): Promise<boolean> {
    const actor = await this.resolveActor(input);
    return AuthorityService.authorize({
      actor,
      action: 'manage',
      resource: { type: 'church', churchId: input.churchId },
    }).allowed;
  }

  async canManageInvitations(
    input: CanManageInvitationsInput,
  ): Promise<boolean[]> {
    const { churchId, invitations } = input;
    const actor = await this.resolveActor(input);
    return invitations.map(
      (invitation) =>
        this.decide({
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
    return this.decide({
      actor,
      question: membershipQuestion(input),
      scope: 'withinMinistry',
    });
  }

  async canManageMinistryMemberships(
    input: CanManageMinistryMembershipsInput,
  ): Promise<MinistryMembershipHints[]> {
    const { churchId, targets } = input;
    const actor = await this.resolveActor(input);
    const allows = (target: MinistryMembershipAuthorityTarget) =>
      this.decide({
        actor,
        question: membershipQuestion({ churchId, target }),
      }).allowed;
    return targets.map((target) => ({
      editRoles: allows({ ...target, operation: 'editRoles' }),
      changeLevel: allows({ ...target, operation: 'changeLevel' }),
      endMembership: allows({ ...target, operation: 'endMembership' }),
    }));
  }

  async decideManageMinistry(
    input: CanManageMinistryInput,
  ): Promise<AuthorityDecision> {
    const { churchId, ministryId, userId, actor } = input;
    if (!(await this.ministryExists(input))) {
      return { allowed: false, reason: 'RESOURCE_NOT_FOUND' };
    }
    return this.decideAuthority({
      churchId,
      userId,
      actor,
      action: 'manage',
      resource: { type: 'ministry', churchId, ministryId },
      scope: 'object',
    });
  }

  async resolveCallerCapabilities(
    input: ResolveCallerCapabilitiesInput,
  ): Promise<CallerCapabilitiesProjection> {
    const { churchId } = input;
    const actor = await this.resolveActor(input);
    const heldRoles = AuthorityService.heldRoles({ actor });
    const ledMinistryIds = new Set(
      heldRoles.flatMap((held) =>
        held.role === 'ministry-leader' ? [held.facts.ministryId] : [],
      ),
    );
    // Keyed by Ministry, in membership order, so one Ministry is listed once.
    const ledMinistries = new Map<MinistryId, LedMinistryCapability>(
      actor.ministryMemberships
        .filter(({ ministryId }) => ledMinistryIds.has(ministryId))
        .map(({ ministryId, ministryName }) => [
          ministryId,
          { ministryId, name: ministryName },
        ]),
    );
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

  private decide(input: DecideForActorInput): AuthorityDecision {
    return AuthorityService.decide({ catalog: this.catalog, ...input });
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
