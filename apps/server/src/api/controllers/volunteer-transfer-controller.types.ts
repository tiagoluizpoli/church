import type { IVolunteerTransferManager } from '../../domain/contracts/application/volunteer-transfer-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure';

export interface VolunteerTransferControllerDependencies {
  volunteerTransferManager: IVolunteerTransferManager;
  sessionGateway: SessionGateway;
}
