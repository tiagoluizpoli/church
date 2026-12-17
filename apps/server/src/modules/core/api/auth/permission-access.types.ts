import type { FastifyRequest } from 'fastify';
import type { MinistryId } from '../../domain/branded-ids/ministry-id';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IMinistryManager } from '../../domain/contracts/application/ministry-manager';
import type { CorePermissionRecords } from '../../domain/permissions/core-access';
import type {
  MinistryPermission,
  PermissionQuestion,
  ReachPermission,
  VolunteerPermission,
} from '../../domain/permissions/permission-question';

/** Who asks, through a gatekeeper that knows the Module's permissions. */
export interface PermissionAccessInput<TRecords = CorePermissionRecords> {
  authorityGuard: IAuthorityGuard<TRecords>;
  request: FastifyRequest;
}

export interface AssertPermissionInput<TRecords = CorePermissionRecords>
  extends PermissionAccessInput<TRecords> {
  question: PermissionQuestion<TRecords>;
}

export interface AssertPermissionHeldInput<TRecords = CorePermissionRecords>
  extends PermissionAccessInput<TRecords> {
  permission: keyof TRecords;
}

export interface AssertMinistryPermissionInput<TRecords = CorePermissionRecords>
  extends PermissionAccessInput<TRecords> {
  permission: MinistryPermission<TRecords>;
  ministryId: MinistryId;
}

export interface ResolvePermittedMinistryInput<TRecords = CorePermissionRecords>
  extends AssertMinistryPermissionInput<TRecords> {
  ministryManager: IMinistryManager;
}

export interface RequireReachInput<TRecords = CorePermissionRecords>
  extends PermissionAccessInput<TRecords> {
  permission: ReachPermission<TRecords>;
}

/** For one permission about the caller's own Volunteer profile. */
export interface AssertOwnVolunteerPermissionInput<
  TRecords = CorePermissionRecords,
> extends PermissionAccessInput<TRecords> {
  permission: VolunteerPermission<TRecords>;
}

export type CreateRoutePermissionHookInput = Pick<
  PermissionAccessInput,
  'authorityGuard'
>;

export type PermissionHook = (request: FastifyRequest) => Promise<void>;
