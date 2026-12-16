import type { AppConfig } from '@church/app-config';
import type { IRedemptionManager } from '../../domain/contracts/application/redemption-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';

export interface MinistryInvitationRedemptionControllerDependencies {
  redemptionManager: IRedemptionManager;
  sessionGateway: SessionGateway;
  config: AppConfig;
}
