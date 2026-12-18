import { nowAsDate } from '@lunalabs/time';
import type { IAuthorityManager } from '../domain/contracts/application/authority-manager';
import type {
  AccessRoleChangeOutcome,
  AccessRoleChangeRequest,
  ChangeAccessRoleInput,
  ChangeChurchAccessOutcome,
  ChangeChurchAccessRequest,
  DbChurchAccessManagerDependencies,
  IChurchAccessManager,
  IsOwnMembershipRequest,
  MayChangeAccessRoleInput,
} from '../domain/contracts/application/church-access-manager';
import type { ChurchAccessRepository } from '../domain/contracts/infrastructure/church-access.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

const OWNER_ROLE = 'owner';
const ADMIN_ROLE = 'admin';

/**
 * One Church's access changes run one at a time: the Church lock is taken
 * first, then the target and the actor's authority are read fresh in the same
 * transaction, so an actor demoted meanwhile can no longer act. Every Admin can
 * be lowered, the only one included: the Owner, whose role is fixed, stays.
 * Nobody gives themselves a Church-wide role; a holder may drop their own.
 */
export class DbChurchAccessManager implements IChurchAccessManager {
  private readonly authorityManager: IAuthorityManager;
  private readonly churchAccessRepository: ChurchAccessRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly grantableRoles: readonly string[];

  constructor({
    authorityManager,
    churchAccessRepository,
    unitOfWork,
    grantableRoles,
  }: DbChurchAccessManagerDependencies) {
    this.authorityManager = authorityManager;
    this.churchAccessRepository = churchAccessRepository;
    this.unitOfWork = unitOfWork;
    this.grantableRoles = grantableRoles;
  }

  changeChurchAccess({
    churchId,
    actorId,
    memberId,
    accessLevel,
  }: ChangeChurchAccessRequest): Promise<ChangeChurchAccessOutcome> {
    const repository = this.churchAccessRepository;
    return this.unitOfWork.run(async (tx) => {
      await repository.lockChurch({ churchId, tx });
      const target = await repository.findTarget({ churchId, memberId, tx });
      if (!target) return { kind: 'not-found' };
      // Administrador given or taken, under the rules of the two operations.
      const allowed = await this.mayChange({
        churchId,
        actorId,
        accessRole: ADMIN_ROLE,
        isSelf: target.userId === actorId,
        grants: accessLevel === 'admin',
        tx,
      });
      if (!allowed) return { kind: 'forbidden' };

      const applied = { kind: 'applied', memberId, accessLevel } as const;
      if (target.accessLevel === accessLevel) {
        return { ...applied, changed: false };
      }
      // Nobody changes the Owner's Church-wide role, the Owner included.
      if (target.isOwner) return { kind: 'church-owner' };

      await repository.saveChange({
        churchId,
        actorId,
        target,
        accessLevel,
        correlationId: crypto.randomUUID(),
        changedAt: nowAsDate(),
        tx,
      });
      return { ...applied, changed: true };
    });
  }

  grantAccessRole(
    request: AccessRoleChangeRequest,
  ): Promise<AccessRoleChangeOutcome> {
    return this.changeAccessRole({ request, grants: true });
  }

  revokeAccessRole(
    request: AccessRoleChangeRequest,
  ): Promise<AccessRoleChangeOutcome> {
    return this.changeAccessRole({ request, grants: false });
  }

  async isOwnMembership({
    churchId,
    userId,
    memberId,
  }: IsOwnMembershipRequest): Promise<boolean> {
    const target = await this.churchAccessRepository.findTarget({
      churchId,
      memberId,
    });
    return target?.userId === userId;
  }

  private async changeAccessRole({
    request,
    grants,
  }: ChangeAccessRoleInput): Promise<AccessRoleChangeOutcome> {
    const { churchId, actorId, memberId, role, ministryId } = request;
    const isOwnerRole = role === OWNER_ROLE;
    // Church-wide roles only; a Ministry Leader changes with the Roles step.
    if (ministryId !== null) return { kind: 'not-grantable' };
    if (!isOwnerRole && !this.grantableRoles.includes(role)) {
      return { kind: 'not-grantable' };
    }
    const repository = this.churchAccessRepository;
    return this.unitOfWork.run(async (tx) => {
      await repository.lockChurch({ churchId, tx });
      const target = await repository.findTarget({ churchId, memberId, tx });
      if (!target) return { kind: 'not-found' };
      // The Owner role is asked as Administrador: who may change that is told
      // the Owner's role is fixed, and nobody else learns of it.
      const allowed = await this.mayChange({
        churchId,
        actorId,
        accessRole: isOwnerRole ? ADMIN_ROLE : role,
        isSelf: target.userId === actorId,
        grants,
        tx,
      });
      if (!allowed) return { kind: 'forbidden' };
      if (isOwnerRole || (role === ADMIN_ROLE && target.isOwner)) {
        return { kind: 'church-owner' };
      }

      const applied = { kind: 'applied', memberId, role, ministryId } as const;
      if (target.churchRoles.includes(role) === grants) {
        return { ...applied, changed: false };
      }
      await repository.saveRoleChange({
        churchId,
        actorId,
        target,
        role,
        granted: grants,
        correlationId: crypto.randomUUID(),
        changedAt: nowAsDate(),
        tx,
      });
      return { ...applied, changed: true };
    });
  }

  /**
   * Giving and taking away from anyone are one permission; dropping your own
   * is another, which never gives.
   */
  private async mayChange({
    churchId,
    actorId,
    accessRole,
    isSelf,
    grants,
    tx,
  }: MayChangeAccessRoleInput): Promise<boolean> {
    const record = { churchId, accessRole, ministryId: null, isSelf };
    const asked = { churchId, userId: actorId, tx };
    const changes = await this.authorityManager.decidePermission({
      ...asked,
      question: { permission: 'core:access-roles.change', record },
    });
    if (changes.allowed) return true;
    if (grants || !isSelf) return false;
    const drops = await this.authorityManager.decidePermission({
      ...asked,
      question: { permission: 'core:own-access-roles.change', record },
    });
    return drops.allowed;
  }
}
