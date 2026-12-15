import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IVolunteerHomeManager } from '../../domain/contracts/application/volunteer-home-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure';

export interface VolunteerControllerDependencies {
  volunteerHomeManager: IVolunteerHomeManager;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
}
