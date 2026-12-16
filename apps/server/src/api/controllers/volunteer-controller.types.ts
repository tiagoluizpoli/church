import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IVolunteerHomeManager } from '../../domain/contracts/application/volunteer-home-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import type { MemberNotificationSchemas } from '../dtos/member-notification.dto';

export interface VolunteerControllerDependencies {
  volunteerHomeManager: IVolunteerHomeManager;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  /** The inbox schemas, for the dashboard's notification preview. */
  memberNotifications: MemberNotificationSchemas;
}
