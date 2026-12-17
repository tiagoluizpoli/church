import type { ISwapRequestManager } from '../../domain/contracts/application/swap-request-manager';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';

export interface SwapRequestControllerDependencies {
  swapRequestManager: ISwapRequestManager;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
}
