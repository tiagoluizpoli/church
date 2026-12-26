import type { AppConfig } from '@church/app-config';
import type { IScheduleReadModel } from '../../domain/contracts/application/schedule-read-model';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';

export interface PrepareScheduleControllerDependencies {
  scheduleReadModel: IScheduleReadModel;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;
  config: AppConfig;
}
