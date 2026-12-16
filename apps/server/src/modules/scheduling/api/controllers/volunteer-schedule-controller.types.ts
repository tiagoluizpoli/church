import type { IVolunteerManager } from '../../domain/contracts/application/volunteer-manager';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';

export interface VolunteerScheduleControllerDependencies {
  volunteerManager: IVolunteerManager;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
}
