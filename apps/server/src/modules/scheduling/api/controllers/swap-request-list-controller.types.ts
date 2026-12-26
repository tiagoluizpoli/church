import type { FastifyRequest } from 'fastify';
import type { SwapRequestId } from '../../domain/branded-ids/swap-request-id';
import type { ISwapRequestListManager } from '../../domain/contracts/application/swap-request-list-manager';
import type { ISwapRequestManager } from '../../domain/contracts/application/swap-request-manager';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';

export interface SwapRequestListControllerDependencies {
  swapRequestListManager: ISwapRequestListManager;
  swapRequestManager: ISwapRequestManager;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;
}

/** The request a mark route acts on, before the caller is authorized for it. */
export interface MarkTargetInput {
  request: FastifyRequest;
  ministryId: MinistryId;
  swapRequestId: SwapRequestId;
}

/** The OpenAPI words of one mark route. */
export interface MarkRouteDocs {
  operationId: string;
  summary: string;
  description: string;
}
