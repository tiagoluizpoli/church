import type { AppConfig } from '@church/app-config';
import type { IAccountDeletionManager } from '../../domain/contracts/application/account-deletion-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';

export interface AccountControllerDependencies {
  accountDeletionManager: IAccountDeletionManager;
  sessionGateway: SessionGateway;
  config: Pick<AppConfig, 'volunteerTransferRateLimit'>;
}
