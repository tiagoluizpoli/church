import type { AppConfig } from '@church/app-config';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IScheduleReadModel } from '../../domain/contracts/application/schedule-read-model';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';

export interface PrepareScheduleControllerDependencies {
  scheduleReadModel: IScheduleReadModel;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard;
  config: AppConfig;
}
