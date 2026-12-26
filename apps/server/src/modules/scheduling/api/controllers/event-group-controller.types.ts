import type { IEventGroupManager } from '../../domain/contracts/application/event-group-manager';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';

export interface EventGroupControllerDependencies {
  eventGroupManager: IEventGroupManager;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;
}
