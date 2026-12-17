import type { FastifyRequest } from 'fastify';
import type { MinistryId } from '../../domain/branded-ids/ministry-id';
import type { IMinistryManager } from '../../domain/contracts/application/ministry-manager';
import type {
  CoreMinistryPermission,
  CorePermission,
  CorePermissionQuestion,
  CoreReachPermission,
} from '../../domain/permissions/core-access';
import type { AuthorityAccessInput } from './authority-access.types';

export interface AssertPermissionInput extends AuthorityAccessInput {
  question: CorePermissionQuestion;
}

export interface AssertPermissionHeldInput extends AuthorityAccessInput {
  permission: CorePermission;
}

export interface AssertMinistryPermissionInput extends AuthorityAccessInput {
  permission: CoreMinistryPermission;
  ministryId: MinistryId;
}

export interface ResolvePermittedMinistryInput
  extends AssertMinistryPermissionInput {
  ministryManager: IMinistryManager;
}

export interface RequireReachInput extends AuthorityAccessInput {
  permission: CoreReachPermission;
}

export type CreateRoutePermissionHookInput = Pick<
  AuthorityAccessInput,
  'authorityGuard'
>;

export type PermissionHook = (request: FastifyRequest) => Promise<void>;
