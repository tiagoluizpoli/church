import type { IRedemptionManager } from '../../domain/contracts/application/redemption-manager';

export interface RedemptionDebugControllerDependencies {
  redemptionManager: IRedemptionManager;
}
