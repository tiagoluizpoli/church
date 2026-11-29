import type { IRedemptionManager } from '../../domain/contracts/application/redemption-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure';

export interface MinistryInvitationRedemptionControllerDependencies {
  redemptionManager: IRedemptionManager;
  sessionGateway: SessionGateway;
}
