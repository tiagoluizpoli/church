import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IChurchModuleManager } from '../../domain/contracts/application/church-module-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';

export interface ChurchModulesControllerDependencies {
  churchModuleManager: IChurchModuleManager;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard;
}
