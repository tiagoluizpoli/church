import type { AppConfig } from '@church/app-config';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IMinistryMembersListManager } from '../../domain/contracts/application/ministry-members-list-manager';
import type { IMinistryMembershipManager } from '../../domain/contracts/application/ministry-membership-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';

export interface MinistryMembersControllerDependencies {
  ministryMembersListManager: IMinistryMembersListManager;
  ministryMembershipManager: IMinistryMembershipManager;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard;
  config: Pick<AppConfig, 'people'>;
}
