import type { FastifyRequest } from 'fastify';
import type { AuthorityDecision } from '../../domain/authority/types';
import type { MinistryId } from '../../domain/branded-ids/ministry-id';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IMinistryManager } from '../../domain/contracts/application/ministry-manager';
import type { CorePermissionQuestion } from '../../domain/permissions/core-access';
import type {
  AskedQuestion,
  MinistryPermission,
  ReachPermission,
  VolunteerPermission,
} from '../../domain/permissions/permission-question';
import type { RefusalCode } from '@/shared/api/utils/error-table.types';

/** A refused decision, and what it answers unless its Module is off. */
export interface RefusalOfInput {
  decision: AuthorityDecision;
  otherwise: RefusalCode;
}

/** Who asks, through a gatekeeper that knows the Module's permissions. */
export interface PermissionAccessInput<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> {
  authorityGuard: IAuthorityGuard<TQuestion>;
  request: FastifyRequest;
}

export interface AssertPermissionInput<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> extends PermissionAccessInput<TQuestion> {
  question: TQuestion;
}

export interface AssertPermissionHeldInput<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> extends PermissionAccessInput<TQuestion> {
  permission: TQuestion['permission'];
}

export interface AssertMinistryPermissionInput<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> extends PermissionAccessInput<TQuestion> {
  permission: MinistryPermission<TQuestion>;
  ministryId: MinistryId;
}

export interface ResolvePermittedMinistryInput<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> extends AssertMinistryPermissionInput<TQuestion> {
  ministryManager: IMinistryManager;
}

/** For one permission a list is read by. */
export interface RequireListAccessInput<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
  TPermission extends ReachPermission<TQuestion> = ReachPermission<TQuestion>,
> extends PermissionAccessInput<TQuestion> {
  permission: TPermission;
}

/** For one permission about the caller's own Volunteer profile. */
export interface AssertOwnVolunteerPermissionInput<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> extends PermissionAccessInput<TQuestion> {
  permission: VolunteerPermission<TQuestion>;
}

export type CreateRoutePermissionHookInput = Pick<
  PermissionAccessInput,
  'authorityGuard'
>;

export type PermissionHook = (request: FastifyRequest) => Promise<void>;
