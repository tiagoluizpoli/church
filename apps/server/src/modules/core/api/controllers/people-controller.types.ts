import type { AppConfig } from '@church/app-config';
import type { FastifyRequest } from 'fastify';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type {
  AccessRoleChangeOutcome,
  AccessRoleChangeRequest,
  IChurchAccessManager,
} from '../../domain/contracts/application/church-access-manager';
import type { IMinistryMembershipManager } from '../../domain/contracts/application/ministry-membership-manager';
import type { IOwnershipTransferManager } from '../../domain/contracts/application/ownership-transfer-manager';
import type { IPeopleListManager } from '../../domain/contracts/application/people-list-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';

export interface PeopleControllerDependencies {
  peopleListManager: IPeopleListManager;
  churchAccessManager: IChurchAccessManager;
  ownershipTransferManager: IOwnershipTransferManager;
  ministryMembershipManager: IMinistryMembershipManager;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard;
  config: Pick<AppConfig, 'people'>;
}

export interface MayChangeOrDropRolesInput {
  request: FastifyRequest;
  /** The Church Membership the route changes. */
  memberId: string;
  /** The request only takes a role away, which its holder may drop. */
  drops: boolean;
}

/** One of the two Access Role routes, which share their body and answer. */
export interface AccessRoleChangeRoute {
  app: FastifyTypedInstance;
  method: 'POST' | 'DELETE';
  operationId: 'grantAccessRole' | 'revokeAccessRole';
  summary: string;
  description: string;
  /** Whether its holder may also drop their own with it. */
  dropsOwn: boolean;
  change: (
    request: AccessRoleChangeRequest,
  ) => Promise<AccessRoleChangeOutcome>;
}

export interface OwnershipTransferRoutesInput {
  app: FastifyTypedInstance;
}
