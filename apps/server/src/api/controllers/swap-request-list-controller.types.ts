import type { FastifyRequest } from 'fastify';
import type { MinistryId, SwapRequestId } from '../../domain/branded-ids';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { ISwapRequestListManager } from '../../domain/contracts/application/swap-request-list-manager';
import type { ISwapRequestManager } from '../../domain/contracts/application/swap-request-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure';

export interface SwapRequestListControllerDependencies {
  swapRequestListManager: ISwapRequestListManager;
  swapRequestManager: ISwapRequestManager;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard;
}

export interface SetMarkInput {
  request: FastifyRequest;
  ministryId: MinistryId;
  swapRequestId: SwapRequestId;
  /** True sets (or takes over) the caller's mark; false clears their own. */
  set: boolean;
  /** Setting only: whether the requester sees the mark; absent keeps a held mark's choice. */
  shared?: boolean;
}

/** The OpenAPI words of one mark route. */
export interface MarkRouteDocs {
  operationId: string;
  summary: string;
  description: string;
}
