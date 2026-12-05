import type { AppConfig } from '@church/app-config';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IMinistryMembersListManager } from '../../domain/contracts/application/ministry-members-list-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure';

export interface MinistryMembersControllerDependencies {
  ministryMembersListManager: IMinistryMembersListManager;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard;
  config: Pick<AppConfig, 'people'>;
}
