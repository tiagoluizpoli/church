import type { AppConfig } from '@church/app-config';
import type { IAccountDeletionManager } from '../../domain/contracts/application/account-deletion-manager';
import type { IAccountPhotoManager } from '../../domain/contracts/application/account-photo-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';

export interface AccountControllerDependencies {
  accountDeletionManager: IAccountDeletionManager;
  accountPhotoManager: IAccountPhotoManager;
  sessionGateway: SessionGateway;
  config: Pick<
    AppConfig,
    'volunteerTransferRateLimit' | 'accountPhotoUploadRateLimit'
  >;
}
