import type { AppConfig } from '@church/app-config';
import type { IAvailabilityCheckManager } from '../../domain/contracts/application/availability-check-manager';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';

export interface PrepareAvailabilityControllerDependencies {
  availabilityCheckManager: IAvailabilityCheckManager;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;
  config: AppConfig;
}
