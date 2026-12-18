import type { ChurchAccessLevel } from '../../authority/types';
import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { UserId } from '../../branded-ids/user-id';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface ChangeChurchAccessRequest {
  /** Both from the authenticated Active Church context, never the payload. */
  churchId: ChurchId;
  actorId: UserId;
  /** Church Membership id. */
  memberId: string;
  accessLevel: ChurchAccessLevel;
}

export type ChangeChurchAccessOutcome =
  | { kind: 'forbidden' }
  | { kind: 'not-found' }
  | { kind: 'church-owner' }
  | {
      kind: 'applied';
      memberId: string;
      accessLevel: ChurchAccessLevel;
      changed: boolean;
    };

export interface AccessRoleChangeRequest {
  /** Both from the authenticated Active Church context, never the payload. */
  churchId: ChurchId;
  actorId: UserId;
  /** Church Membership id. */
  memberId: string;
  /** Any name: one these operations don't give is refused. */
  role: string;
  /** Null for a Church-wide role. */
  ministryId: MinistryId | null;
}

export type AccessRoleChangeOutcome =
  | { kind: 'forbidden' }
  | { kind: 'not-found' }
  | { kind: 'church-owner' }
  | { kind: 'not-grantable' }
  | {
      kind: 'applied';
      memberId: string;
      role: string;
      ministryId: MinistryId | null;
      /** False when the person already held it, or didn't: nothing written. */
      changed: boolean;
    };

export interface IsOwnMembershipRequest {
  churchId: ChurchId;
  userId: UserId;
  /** Church Membership id. */
  memberId: string;
}

export interface MayChangeAccessRoleInput {
  churchId: ChurchId;
  actorId: UserId;
  accessRole: string;
  isSelf: boolean;
  /** Giving it, or taking it away. */
  grants: boolean;
  tx: TransactionContext;
}

export interface ChangeAccessRoleInput {
  request: AccessRoleChangeRequest;
  grants: boolean;
}

export interface IChurchAccessManager {
  /** Sets a Church Member's Church access; the Owner's is fixed. */
  changeChurchAccess(
    input: ChangeChurchAccessRequest,
  ): Promise<ChangeChurchAccessOutcome>;
  /** Gives a Church-wide Access Role; the Owner's is fixed. */
  grantAccessRole(
    input: AccessRoleChangeRequest,
  ): Promise<AccessRoleChangeOutcome>;
  /** Takes a Church-wide Access Role away, or drops your own. */
  revokeAccessRole(
    input: AccessRoleChangeRequest,
  ): Promise<AccessRoleChangeOutcome>;
  /** Whether this Church Membership is the User's own. */
  isOwnMembership(input: IsOwnMembershipRequest): Promise<boolean>;
}

export interface DbChurchAccessManagerDependencies {
  authorityManager: IAuthorityManager;
  churchAccessRepository: ChurchAccessRepository;
  unitOfWork: UnitOfWork;
  /**
   * The Church-wide Access Roles these operations give, each Module's own
   * (Administrador, Financeiro). The Owner's is never given here.
   */
  grantableRoles: readonly string[];
}
