import type { AppConfig } from '@church/app-config';
import type { IVolunteerTransferManager } from '../../domain/contracts/application/volunteer-transfer-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure';

export interface VolunteerTransferControllerDependencies {
  volunteerTransferManager: IVolunteerTransferManager;
  sessionGateway: SessionGateway;
  config: Pick<AppConfig, 'volunteerTransferRateLimit'>;
}
